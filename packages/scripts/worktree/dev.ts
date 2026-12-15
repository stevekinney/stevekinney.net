#!/usr/bin/env bun
/**
 * Run this checkout's dev server as a Pueue task, so it starts on request, outlives the session
 * that started it, and stops by its task id rather than by a command-name pattern:
 *
 *   bun packages/scripts/worktree/dev.ts start [--wait] [--json]
 *   bun packages/scripts/worktree/dev.ts status [--json]
 *   bun packages/scripts/worktree/dev.ts logs [--lines <n>]
 *   bun packages/scripts/worktree/dev.ts stop [--json]
 *
 * `start` adds `dev-server.ts` to the `stevekinney-net-dev` group under a label derived from the
 * checkout's real path. It reuses a live task, refuses while a server it did not start answers for
 * this checkout, and with `--wait` returns once the server answers or the task ends.
 *
 * `status` prints one state: `stopped`, `queued`, `paused`, `stashed`, `starting`, `ready`, `failed`,
 * `external` (a recorded server answers and no task of this checkout runs it) or `unavailable`
 * (Pueue cannot be read, or several live tasks claim this checkout).
 *
 * `stop` ends only what this checkout's task started: SIGTERM, which the supervisor forwards, then
 * Pueue's kill after a grace period. With no live task it signals nothing, and it refuses while a
 * server started some other way still answers, so a worktree removal never ends a server someone
 * started by hand. It never needs the Pueue daemon when there is nothing to stop.
 *
 * Exit codes: 0 done, 1 refused or failed, 2 invalid usage.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { RECORD_SEGMENTS } from './dev-server.ts';
import { canonicalPath, findCheckout } from './ports.ts';
import {
  Pueue,
  PueueUnavailable,
  describeTask,
  isLive,
  ownedTasks,
  taskLabel,
  type PueueTask,
} from './pueue.ts';

export const DEV_GROUP = 'stevekinney-net-dev';
const LOCK_SEGMENTS = ['tmp', 'worktree', 'dev.lock'] as const;
export const STOP_GRACE_MILLISECONDS = 15_000;
/** The content build and Vite's first page come before the first answer. */
const START_WAIT_MILLISECONDS = 5 * 60_000;
const POLL_MILLISECONDS = 500;

export type DevState =
  | 'stopped'
  | 'queued'
  | 'paused'
  | 'stashed'
  | 'starting'
  | 'ready'
  | 'failed'
  | 'external'
  | 'unavailable';

export interface DevStatus {
  checkoutPath: string;
  state: DevState;
  observedAt: string;
  taskId?: number;
  url?: string;
  reason?: string;
}

export interface ServerRecord {
  url: string;
  pid: number;
}

/** Everything `dev.ts` touches outside itself; tests substitute a fake. */
export interface DevWorld {
  pueue: Pueue;
  environment: Readonly<Record<string, string | undefined>>;
  /** The checkout's top-level directory, resolved. */
  root: string;
  /** The absolute path of the Bun running this script; the task inherits the adding shell's PATH. */
  runtime: string;
  readRecord: (root: string) => ServerRecord | undefined;
  answers: (url: string) => Promise<boolean>;
  isAlive: (pid: number) => boolean;
  sleep: (milliseconds: number) => Promise<void>;
  now: () => number;
  pid: number;
}

function readRecordFile(root: string): ServerRecord | undefined {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(join(root, ...RECORD_SEGMENTS), 'utf8'));
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { url, pid } = value as { url?: unknown; pid?: unknown };
  if (typeof url !== 'string' || typeof pid !== 'number') return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1') return undefined;
  } catch {
    return undefined;
  }
  return { url, pid };
}

async function serverAnswers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return response.ok;
  } catch {
    return false;
  }
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
}

class DevRefusal extends Error {}

function defaultWorld(cwd: string): DevWorld {
  const checkout = findCheckout(cwd);
  if (checkout === undefined) throw new DevRefusal(`${cwd} is not inside a Git checkout.`);
  return {
    pueue: new Pueue(),
    environment: process.env,
    root: checkout.root,
    runtime: process.execPath,
    readRecord: readRecordFile,
    answers: serverAnswers,
    isAlive: processAlive,
    sleep: (milliseconds) => Bun.sleep(milliseconds),
    now: Date.now,
    pid: process.pid,
  };
}

interface Observation {
  label: string;
  owned: PueueTask[];
  live: PueueTask[];
  server: ServerRecord | undefined;
}

async function liveServer(world: DevWorld): Promise<ServerRecord | undefined> {
  const record = world.readRecord(world.root);
  if (record === undefined || !world.isAlive(record.pid)) return undefined;
  return (await world.answers(record.url)) ? record : undefined;
}

/** With `pueueOptional`, an unreadable Pueue counts as no task, so `stop` never needs the daemon. */
async function observe(world: DevWorld, pueueOptional = false): Promise<Observation> {
  const label = taskLabel('dev', world.root);
  let tasks: PueueTask[];
  try {
    tasks = world.pueue.tasks();
  } catch (error) {
    if (!(pueueOptional && error instanceof PueueUnavailable)) throw error;
    tasks = [];
  }
  const owned = ownedTasks(tasks, label, world.root);
  const live = owned.filter((task) => isLive(task.state));
  return { label, owned, live, server: await liveServer(world) };
}

function stateOf(observation: Observation): Omit<DevStatus, 'checkoutPath' | 'observedAt'> {
  const { live, owned, server } = observation;
  if (live.length > 1) {
    return {
      state: 'unavailable',
      reason: `tasks ${live.map((task) => task.id).join(', ')} all claim this checkout; stop them with pueue kill`,
    };
  }
  const task = live[0];
  if (task !== undefined) {
    const base = { taskId: task.id };
    if (task.state === 'running') {
      return server === undefined
        ? { ...base, state: 'starting' }
        : { ...base, state: 'ready', url: server.url };
    }
    if (task.state === 'queued' || task.state === 'paused' || task.state === 'stashed') {
      return { ...base, state: task.state };
    }
    return { ...base, state: 'unavailable', reason: `task ${task.id} is ${task.state}` };
  }
  if (server !== undefined) {
    return {
      state: 'external',
      url: server.url,
      reason: `process ${server.pid} serves this checkout and no task of this checkout runs it`,
    };
  }
  const last = owned.at(-1);
  if (last?.result !== undefined && last.result.kind !== 'success') {
    return { state: 'failed', taskId: last.id, reason: describeTask(last) };
  }
  return { state: 'stopped' };
}

export async function devStatus(world: DevWorld): Promise<DevStatus> {
  const observedAt = new Date(world.now()).toISOString();
  try {
    return { checkoutPath: world.root, observedAt, ...stateOf(await observe(world)) };
  } catch (error) {
    if (!(error instanceof PueueUnavailable)) throw error;
    return { checkoutPath: world.root, state: 'unavailable', observedAt, reason: error.message };
  }
}

/** Hold the checkout's lock: a directory holding its holder's pid. A dead holder's is taken over. */
async function withLock<T>(world: DevWorld, work: () => Promise<T>): Promise<T> {
  const lock = join(world.root, ...LOCK_SEGMENTS);
  mkdirSync(join(lock, '..'), { recursive: true });
  for (let attempt = 0; ; attempt += 1) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
      let holder: number | undefined;
      try {
        holder = Number.parseInt(readFileSync(join(lock, 'pid'), 'utf8'), 10);
      } catch {
        holder = undefined;
      }
      // A lock without a pid may be one being taken right now: only a dead holder is recovered.
      if (attempt > 0 || holder === undefined || Number.isNaN(holder) || world.isAlive(holder)) {
        throw new DevRefusal(`another start or stop holds ${lock}; try again when it finishes`);
      }
      rmSync(lock, { recursive: true, force: true });
    }
  }
  try {
    writeFileSync(join(lock, 'pid'), String(world.pid));
    return await work();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

function removeFinished(world: DevWorld, owned: readonly PueueTask[]): void {
  for (const task of owned) if (!isLive(task.state)) world.pueue.remove(task.id);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** The task's command: one process, so Pueue's SIGTERM reaches the supervisor. */
export function devCommand(world: Pick<DevWorld, 'root' | 'runtime'>): string {
  const supervisor = join(world.root, 'packages', 'scripts', 'worktree', 'dev-server.ts');
  return `exec ${shellQuote(world.runtime)} ${shellQuote(supervisor)}`;
}

export async function devStart(world: DevWorld, wait: boolean): Promise<DevStatus> {
  const taskId = await withLock(world, async () => {
    const observation = await observe(world);
    const current = stateOf(observation);
    if (current.state === 'unavailable' || current.state === 'external') {
      throw new DevRefusal(`Not starting: ${current.reason ?? current.state}.`);
    }
    if (current.state === 'paused' || current.state === 'stashed') {
      throw new DevRefusal(
        `Task ${current.taskId} is ${current.state}; nothing answers until it is resumed (pueue start ${current.taskId}).`,
      );
    }
    const existing = observation.live[0]?.id;
    if (existing !== undefined) return existing;
    removeFinished(world, observation.owned);
    world.pueue.ensureGroup(DEV_GROUP);
    return world.pueue.addTask({
      group: DEV_GROUP,
      label: observation.label,
      workingDirectory: world.root,
      command: devCommand(world),
      environment: world.environment,
    });
  });
  // The wait does not hold the lock, so `stop` can interrupt it.
  if (!wait) return devStatus(world);
  const deadline = world.now() + START_WAIT_MILLISECONDS;
  for (;;) {
    const status = await devStatus(world);
    if (status.state !== 'starting' && status.state !== 'queued') return status;
    if (world.now() >= deadline) {
      return {
        ...status,
        reason: `task ${taskId} has not answered after ${START_WAIT_MILLISECONDS / 1000} s`,
      };
    }
    await world.sleep(POLL_MILLISECONDS);
  }
}

async function waitForEnd(
  world: DevWorld,
  id: number,
  label: string,
  until: number,
): Promise<boolean> {
  for (;;) {
    const task = ownedTasks(world.pueue.tasks(), label, world.root).find((item) => item.id === id);
    if (task === undefined || !isLive(task.state)) return true;
    if (world.now() >= until) return false;
    await world.sleep(POLL_MILLISECONDS);
  }
}

export async function devStop(world: DevWorld): Promise<DevStatus> {
  return withLock(world, async () => {
    const observation = await observe(world, true);
    if (observation.live.length > 1) {
      throw new DevRefusal(
        `Not stopping: ${stateOf(observation).reason ?? 'several tasks claim this checkout'}.`,
      );
    }
    const task = observation.live[0];
    if (task === undefined) {
      if (observation.server !== undefined) {
        throw new DevRefusal(
          `A server this checkout's task did not start answers at ${observation.server.url} (process ${observation.server.pid}); stop it where it was started.`,
        );
      }
      removeFinished(world, observation.owned);
      return {
        checkoutPath: world.root,
        state: 'stopped',
        observedAt: new Date(world.now()).toISOString(),
      };
    }
    if (task.state === 'running') {
      world.pueue.kill(task.id, 'SIGTERM');
      if (
        !(await waitForEnd(
          world,
          task.id,
          observation.label,
          world.now() + STOP_GRACE_MILLISECONDS,
        ))
      ) {
        world.pueue.kill(task.id);
        await waitForEnd(world, task.id, observation.label, world.now() + STOP_GRACE_MILLISECONDS);
      }
    } else {
      world.pueue.kill(task.id);
      await waitForEnd(world, task.id, observation.label, world.now() + STOP_GRACE_MILLISECONDS);
    }
    const after = await observe(world);
    removeFinished(world, after.owned);
    if (after.live.length > 0) throw new DevRefusal(`Task ${task.id} is still live after kill.`);
    if (after.server !== undefined) {
      throw new DevRefusal(
        `Task ${task.id} ended but a server still answers at ${after.server.url} (process ${after.server.pid}).`,
      );
    }
    return devStatus(world);
  });
}

function describeStatus(status: DevStatus): string {
  const parts = [`${status.checkoutPath}: ${status.state}`];
  if (status.taskId !== undefined) parts.push(`task ${status.taskId}`);
  if (status.url !== undefined) parts.push(status.url);
  if (status.reason !== undefined) parts.push(status.reason);
  return parts.join(', ');
}

class UsageError extends Error {}

const USAGE =
  'Usage: bun packages/scripts/worktree/dev.ts <start [--wait]|status|logs [--lines <n>]|stop> [--json]';

export async function runDev(
  argv: readonly string[],
  makeWorld: () => DevWorld,
): Promise<{ code: number; output: string }> {
  const flags = new Set(argv.filter((argument) => argument.startsWith('--')));
  const linesIndex = argv.indexOf('--lines');
  const linesValue = linesIndex === -1 ? undefined : argv[linesIndex + 1];
  const [command, ...rest] = argv.filter(
    (argument, index) =>
      !argument.startsWith('--') && (linesIndex === -1 || index !== linesIndex + 1),
  );
  const known = new Set(['--json', '--wait', '--lines']);
  if (command === undefined || rest.length > 0 || [...flags].some((flag) => !known.has(flag))) {
    throw new UsageError(USAGE);
  }
  const json = flags.has('--json');
  const report = (status: DevStatus, ok: boolean): { code: number; output: string } => ({
    code: ok ? 0 : 1,
    output: json ? JSON.stringify(status) : describeStatus(status),
  });
  try {
    const world = makeWorld();
    switch (command) {
      case 'status': {
        const status = await devStatus(world);
        return report(status, status.state !== 'unavailable');
      }
      case 'start': {
        const wait = flags.has('--wait');
        const status = await devStart(world, wait);
        const ok = wait
          ? status.state === 'ready'
          : status.state !== 'failed' && status.state !== 'unavailable';
        return report(status, ok);
      }
      case 'stop':
        return report(await devStop(world), true);
      case 'logs': {
        const lines = Number.parseInt(linesValue ?? '100', 10);
        if (!Number.isInteger(lines) || lines <= 0)
          throw new UsageError('--lines must be a positive integer.');
        const status = await devStatus(world);
        if (status.taskId === undefined) {
          return {
            code: 1,
            output: `${status.checkoutPath} has no task to read (${status.state}).`,
          };
        }
        return { code: 0, output: world.pueue.log(status.taskId, lines).trimEnd() };
      }
      default:
        throw new UsageError(`Unknown command ${command}.\n${USAGE}`);
    }
  } catch (error) {
    if (error instanceof DevRefusal || error instanceof PueueUnavailable) {
      return {
        code: 1,
        output: json ? JSON.stringify({ ok: false, error: error.message }) : error.message,
      };
    }
    throw error;
  }
}

if (import.meta.main) {
  const cwd = canonicalPath(process.cwd());
  try {
    const result = await runDev(process.argv.slice(2), () => defaultWorld(cwd));
    (result.code === 0 ? console.log : console.error)(result.output);
    process.exitCode = result.code;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
