import { describe, expect, test } from 'bun:test';

import {
  Pueue,
  PueueUnavailable,
  ownedTasks,
  parseStatus,
  secretNames,
  taskLabel,
  type CommandResult,
} from './pueue.ts';

const STATUS = JSON.stringify({
  tasks: {
    '3': {
      id: 3,
      label: 'stevekinney-net-dev-aaaa',
      path: '/checkout',
      group: 'stevekinney-net-dev',
      envs: { SECRET_TOKEN: 'never read' },
      status: { Running: { start: 'now' } },
    },
    '1': {
      id: 1,
      label: 'other',
      path: '/checkout',
      group: 'default',
      status: { Done: { result: { Failed: 2 } } },
    },
    '2': { id: 2, path: '/elsewhere', status: { Done: { result: 'Killed' } } },
    '9': { label: 'no id' },
  },
  groups: { default: {}, 'stevekinney-net-dev': {} },
});

describe('parseStatus', () => {
  test('reads states and results, sorts by id, drops unreadable tasks and environments', () => {
    const tasks = parseStatus(STATUS);
    expect(tasks.map((task) => task.id)).toEqual([1, 2, 3]);
    expect(tasks[0]?.result).toEqual({ kind: 'failed', code: 2 });
    expect(tasks[1]?.result).toEqual({ kind: 'killed' });
    expect(tasks[2]?.state).toBe('running');
    expect(JSON.stringify(tasks)).not.toContain('never read');
  });

  test('anything but a status document means Pueue is unavailable', () => {
    expect(() => parseStatus('not json')).toThrow(PueueUnavailable);
    expect(() => parseStatus('{}')).toThrow(PueueUnavailable);
  });
});

test('a task is owned only when its label and its path both match', () => {
  const tasks = parseStatus(STATUS);
  expect(ownedTasks(tasks, 'stevekinney-net-dev-aaaa', '/checkout').map((task) => task.id)).toEqual(
    [3],
  );
  expect(ownedTasks(tasks, 'stevekinney-net-dev-aaaa', '/elsewhere')).toEqual([]);
});

test('labels differ by checkout and are stable for one', () => {
  expect(taskLabel('dev', '/a')).toBe(taskLabel('dev', '/a'));
  expect(taskLabel('dev', '/a')).not.toBe(taskLabel('dev', '/b'));
});

test('secretNames finds credential-shaped variables only', () => {
  expect(
    secretNames({
      TURBO_TOKEN: 'x',
      CLOUDFLARE_API_KEY: 'x',
      DB_PASSWORD: 'x',
      PATH: 'x',
      SSH_AUTH_SOCK: 'x',
      UNSET_SECRET: undefined,
    }),
  ).toEqual(['CLOUDFLARE_API_KEY', 'DB_PASSWORD', 'TURBO_TOKEN']);
});

describe('Pueue client', () => {
  test('addTask unsets credentials through env -u and returns the printed id', () => {
    const commands: string[][] = [];
    const pueue = new Pueue((command): CommandResult => {
      commands.push(command);
      return { code: 0, stdout: '12\n', stderr: '' };
    });
    const id = pueue.addTask({
      group: 'g',
      label: 'l',
      workingDirectory: '/checkout',
      command: 'exec bun x.ts',
      environment: { TURBO_TOKEN: 'secret', PATH: '/bin' },
    });
    expect(id).toBe(12);
    expect(commands[0]?.slice(0, 4)).toEqual(['env', '-u', 'TURBO_TOKEN', 'pueue']);
    expect(commands[0]).not.toContain('secret');
  });

  test('a missing binary or a stopped daemon is PueueUnavailable', () => {
    const missing = new Pueue(() => ({ code: 127, stdout: '', stderr: 'not found' }));
    expect(() => missing.tasks()).toThrow(PueueUnavailable);
    const stopped = new Pueue(() => ({ code: 1, stdout: '', stderr: 'Did you start it?' }));
    expect(() => stopped.tasks()).toThrow(PueueUnavailable);
  });

  test('ensureGroup adds a missing group and always lifts its limit', () => {
    const commands: string[][] = [];
    const pueue = new Pueue((command) => {
      commands.push(command);
      return { code: 0, stdout: STATUS, stderr: '' };
    });
    pueue.ensureGroup('fresh');
    expect(commands.slice(1)).toEqual([
      ['pueue', 'group', 'add', 'fresh'],
      ['pueue', 'parallel', '--group', 'fresh', '0'],
    ]);
  });
});
