import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DEV_GROUP,
  devCommand,
  devStart,
  devStatus,
  devStop,
  runDev,
  type DevWorld,
  type ServerRecord,
} from './dev.ts';
import { canonicalPath } from './ports.ts';
import { Pueue, PueueUnavailable, taskLabel, type PueueTask, type TaskState } from './pueue.ts';

/** A daemon in memory: tasks, and what each kill does to them. */
class FakePueue extends Pueue {
  tasksById = new Map<number, PueueTask>();
  nextId = 1;
  available = true;
  /** Whether a running task ends when it gets SIGTERM; a stuck supervisor does not. */
  endsOnTerm = true;
  calls: string[] = [];

  constructor() {
    super(() => {
      throw new Error('the fake never runs a command');
    });
  }

  override tasks(): PueueTask[] {
    if (!this.available) throw new PueueUnavailable('daemon is down');
    return [...this.tasksById.values()];
  }

  override ensureGroup(group: string): void {
    this.calls.push(`group ${group}`);
  }

  override addTask(options: { group: string; label: string; workingDirectory: string }): number {
    const id = this.nextId++;
    this.tasksById.set(id, {
      id,
      label: options.label,
      path: options.workingDirectory,
      group: options.group,
      state: 'running',
    });
    this.calls.push(`add ${id}`);
    return id;
  }

  override kill(id: number, signal?: 'SIGTERM'): void {
    this.calls.push(signal === undefined ? `kill ${id}` : `term ${id}`);
    const task = this.tasksById.get(id);
    if (task === undefined) return;
    if (signal === undefined || this.endsOnTerm) {
      this.tasksById.set(id, { ...task, state: 'done', result: { kind: 'killed' } });
    }
  }

  override remove(id: number): void {
    this.calls.push(`remove ${id}`);
    this.tasksById.delete(id);
  }

  override log(): string {
    return 'log output\n';
  }

  seed(state: TaskState, overrides: Partial<PueueTask> = {}): PueueTask {
    const task: PueueTask = {
      id: this.nextId++,
      label: undefined,
      path: '',
      group: DEV_GROUP,
      state,
      ...overrides,
    };
    this.tasksById.set(task.id, task);
    return task;
  }
}

let root: string;
let pueue: FakePueue;
let record: ServerRecord | undefined;
let answering: boolean;
let clock: number;

function world(): DevWorld {
  return {
    pueue,
    environment: { TURBO_TOKEN: 'secret' },
    root,
    runtime: '/opt/bun/bin/bun',
    readRecord: () => record,
    answers: async () => answering,
    isAlive: () => true,
    sleep: async (milliseconds) => {
      clock += milliseconds;
      // A task that is running comes up once the supervisor has had a moment.
      if (pueue.tasks().some((task) => task.state === 'running')) {
        record = { url: 'http://127.0.0.1:20000', pid: 42 };
        answering = true;
      }
    },
    now: () => clock,
    pid: process.pid,
  };
}

function ownTask(state: TaskState, overrides: Partial<PueueTask> = {}): PueueTask {
  return pueue.seed(state, { label: taskLabel('dev', root), path: root, ...overrides });
}

beforeEach(() => {
  root = canonicalPath(mkdtempSync(join(tmpdir(), 'worktree-dev-')));
  pueue = new FakePueue();
  record = undefined;
  answering = false;
  clock = 0;
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('status', () => {
  test('nothing running is stopped', async () => {
    expect((await devStatus(world())).state).toBe('stopped');
  });

  test('a running task whose server answers is ready', async () => {
    ownTask('running');
    record = { url: 'http://127.0.0.1:20000', pid: 42 };
    answering = true;
    expect(await devStatus(world())).toMatchObject({ state: 'ready', url: record.url });
  });

  test('a running task with no answering server is starting', async () => {
    ownTask('running');
    expect((await devStatus(world())).state).toBe('starting');
  });

  test('a server with no task of this checkout is external', async () => {
    record = { url: 'http://127.0.0.1:4444', pid: 42 };
    answering = true;
    expect((await devStatus(world())).state).toBe('external');
  });

  test('a task with the same label in another directory is not this checkout’s', async () => {
    ownTask('running', { path: '/somewhere/else' });
    expect((await devStatus(world())).state).toBe('stopped');
  });

  test('the last task failing is failed', async () => {
    ownTask('done', { result: { kind: 'failed', code: 3 } });
    expect(await devStatus(world())).toMatchObject({
      state: 'failed',
      reason: 'Task 1 failed with exit 3.',
    });
  });

  test('two live tasks for one checkout are unavailable', async () => {
    ownTask('running');
    ownTask('queued');
    expect((await devStatus(world())).state).toBe('unavailable');
  });

  test('a stopped daemon is unavailable', async () => {
    pueue.available = false;
    expect((await devStatus(world())).state).toBe('unavailable');
  });
});

describe('start', () => {
  test('adds one task in its own group and waits until the server answers', async () => {
    const status = await devStart(world(), true);
    expect(status.state).toBe('ready');
    expect(pueue.calls).toEqual([`group ${DEV_GROUP}`, 'add 1']);
  });

  test('reuses a live task instead of adding another', async () => {
    ownTask('running');
    await devStart(world(), false);
    expect(pueue.calls).toEqual([]);
  });

  test('refuses while a server it did not start answers', async () => {
    record = { url: 'http://127.0.0.1:4444', pid: 42 };
    answering = true;
    await expect(devStart(world(), false)).rejects.toThrow('Not starting');
  });

  test('refuses a paused task rather than waiting on it', async () => {
    ownTask('paused');
    await expect(devStart(world(), true)).rejects.toThrow('paused');
  });

  test('removes this checkout’s finished tasks before adding', async () => {
    ownTask('done', { result: { kind: 'success' } });
    await devStart(world(), false);
    expect(pueue.calls).toEqual(['remove 1', `group ${DEV_GROUP}`, 'add 2']);
  });

  test('releases its lock', async () => {
    await devStart(world(), false);
    expect(existsSync(join(root, 'tmp', 'worktree', 'dev.lock'))).toBe(false);
  });
});

describe('stop', () => {
  test('with nothing running it signals nothing and needs no daemon', async () => {
    pueue.available = false;
    expect((await devStop(world())).state).toBe('stopped');
  });

  test('refuses to end a server it did not start', async () => {
    record = { url: 'http://127.0.0.1:20000', pid: 42 };
    answering = true;
    await expect(devStop(world())).rejects.toThrow('did not start');
  });

  test('sends SIGTERM and removes the finished task', async () => {
    ownTask('running');
    record = { url: 'http://127.0.0.1:20000', pid: 42 };
    answering = true;
    // The supervisor removes its record when its server exits.
    const original = pueue.kill.bind(pueue);
    pueue.kill = (id, signal): void => {
      original(id, signal);
      record = undefined;
    };
    expect((await devStop(world())).state).toBe('stopped');
    expect(pueue.calls).toEqual(['term 1', 'remove 1']);
  });

  test('hard-kills a task that ignores SIGTERM after the grace period', async () => {
    ownTask('running');
    pueue.endsOnTerm = false;
    const original = pueue.kill.bind(pueue);
    pueue.kill = (id, signal): void => {
      original(id, signal);
      if (signal === undefined) record = undefined;
    };
    expect((await devStop(world())).state).toBe('stopped');
    expect(pueue.calls).toEqual(['term 1', 'kill 1', 'remove 1']);
  });
});

describe('runDev', () => {
  test('rejects unknown flags as usage errors', async () => {
    await expect(runDev(['status', '--nope'], world)).rejects.toThrow('Usage');
  });

  test('prints one JSON object for status', async () => {
    const result = await runDev(['status', '--json'], world);
    expect(JSON.parse(result.output)).toMatchObject({ state: 'stopped', checkoutPath: root });
  });

  test('a start --wait that does not reach ready exits 1', async () => {
    ownTask('done', { result: { kind: 'failed', code: 1 } });
    pueue.addTask = (): number => {
      const task = ownTask('done', { result: { kind: 'failed', code: 2 } });
      return task.id;
    };
    expect((await runDev(['start', '--wait'], world)).code).toBe(1);
  });

  test('logs reads the owned task', async () => {
    ownTask('running');
    expect(await runDev(['logs', '--lines', '5'], world)).toEqual({
      code: 0,
      output: 'log output',
    });
  });
});

test('the task command execs the absolute runtime, quoted', () => {
  expect(devCommand({ root: "/it's here", runtime: '/opt/bun/bin/bun' })).toBe(
    `exec '/opt/bun/bin/bun' '/it'\\''s here/packages/scripts/worktree/dev-server.ts'`,
  );
});
