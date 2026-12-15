/**
 * The Pueue client the worktree scripts use. Pueue owns the long-lived dev server a checkout
 * starts: its daemon outlives the session that started a task, so any later session can read the
 * task's state and log and stop it by its id, never by a command-name pattern.
 *
 * A task belongs to a checkout only when its label and its working directory both match. Pueue
 * stores the environment of `pueue add` in its state file and prints it in `pueue status --json`,
 * so `addTask` unsets credential-named variables first and nothing here keeps or prints `envs`.
 */
import { createHash } from 'node:crypto';

import { canonicalPath } from './ports.ts';

export type TaskState = 'queued' | 'running' | 'paused' | 'stashed' | 'locked' | 'done' | 'unknown';

export type TaskResult =
  | { kind: 'success' }
  | { kind: 'failed'; code: number }
  | { kind: 'killed' }
  | { kind: 'other'; detail: string };

/** The parts of a Pueue task the scripts read. The environment is never kept. */
export interface PueueTask {
  id: number;
  label: string | undefined;
  path: string;
  group: string;
  state: TaskState;
  result?: TaskResult;
}

export class PueueUnavailable extends Error {}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a command to completion; a program that cannot start is exit 127. */
export type Runner = (command: string[]) => CommandResult;

export const defaultRunner: Runner = (command) => {
  try {
    const result = Bun.spawnSync(command, { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
    return {
      code: result.exitCode ?? 1,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  } catch (error) {
    return {
      code: 127,
      stdout: '',
      stderr: error instanceof Error ? error.message : String(error),
    };
  }
};

const STATE_BY_VARIANT: Readonly<Record<string, TaskState>> = {
  Queued: 'queued',
  Running: 'running',
  Paused: 'paused',
  Stashed: 'stashed',
  Locked: 'locked',
  Done: 'done',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stateFor(variant: string): TaskState {
  return Object.hasOwn(STATE_BY_VARIANT, variant)
    ? (STATE_BY_VARIANT[variant] ?? 'unknown')
    : 'unknown';
}

/** Pueue's `result`: `"Success"`, `"Killed"`, `{ "Failed": n }`, or another variant. */
function parseResult(value: unknown): TaskResult {
  if (value === 'Success') return { kind: 'success' };
  if (value === 'Killed') return { kind: 'killed' };
  if (isRecord(value) && typeof value['Failed'] === 'number') {
    return { kind: 'failed', code: value['Failed'] };
  }
  if (typeof value === 'string') return { kind: 'other', detail: value };
  if (isRecord(value)) return { kind: 'other', detail: Object.keys(value).join(',') || 'unknown' };
  return { kind: 'other', detail: 'unknown' };
}

function parseTask(value: unknown): PueueTask | undefined {
  if (!isRecord(value)) return undefined;
  const { id, label, path, group, status } = value;
  if (typeof id !== 'number' || typeof path !== 'string') return undefined;
  let state: TaskState = 'unknown';
  let result: TaskResult | undefined;
  if (typeof status === 'string') {
    state = stateFor(status);
  } else if (isRecord(status)) {
    const variant = Object.keys(status)[0] ?? '';
    state = stateFor(variant);
    const body = status[variant];
    if (state === 'done') result = parseResult(isRecord(body) ? body['result'] : undefined);
  }
  return {
    id,
    label: typeof label === 'string' ? label : undefined,
    path,
    group: typeof group === 'string' ? group : 'default',
    state,
    ...(result === undefined ? {} : { result }),
  };
}

/** Every task in a `pueue status --json` document, sorted by id. */
export function parseStatus(text: string): PueueTask[] {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw new PueueUnavailable('pueue status --json did not print JSON');
  }
  if (!isRecord(document) || !isRecord(document['tasks'])) {
    throw new PueueUnavailable('pueue status --json has no tasks object');
  }
  return Object.values(document['tasks'])
    .map(parseTask)
    .filter((task): task is PueueTask => task !== undefined)
    .toSorted((left, right) => left.id - right.id);
}

function parseGroups(text: string): string[] {
  try {
    const document: unknown = JSON.parse(text);
    return isRecord(document) && isRecord(document['groups'])
      ? Object.keys(document['groups'])
      : [];
  } catch {
    return [];
  }
}

/** The label for `kind` in the checkout at `root`: a task belongs to a directory, not a branch. */
export function taskLabel(kind: string, root: string): string {
  const digest = createHash('sha256').update(canonicalPath(root)).digest('hex').slice(0, 8);
  return `stevekinney-net-${kind}-${digest}`;
}

/** The tasks whose label and working directory both say they are this checkout's. */
export function ownedTasks(tasks: readonly PueueTask[], label: string, root: string): PueueTask[] {
  const path = canonicalPath(root);
  return tasks.filter((task) => task.label === label && canonicalPath(task.path) === path);
}

export function isLive(state: TaskState): boolean {
  return state !== 'done';
}

/** A variable name that looks like it holds a credential. */
const SECRET_NAME = /(?:_KEY$|^KEY$|TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIAL)/i;

/** The names in `environment` that `addTask` unsets before Pueue can store them. */
export function secretNames(environment: Readonly<Record<string, string | undefined>>): string[] {
  return Object.keys(environment)
    .filter((name) => environment[name] !== undefined && SECRET_NAME.test(name))
    .toSorted();
}

export function describeTask(task: PueueTask): string {
  const result = task.result;
  let ending: string;
  if (result === undefined) ending = task.state;
  else if (result.kind === 'success') ending = 'succeeded';
  else if (result.kind === 'failed') ending = `failed with exit ${result.code}`;
  else if (result.kind === 'killed') ending = 'was killed';
  else ending = `ended (${result.detail})`;
  return `Task ${task.id} ${ending}.`;
}

export class Pueue {
  constructor(private readonly runner: Runner = defaultRunner) {}

  private checked(args: string[], unset: readonly string[] = []): string {
    const command =
      unset.length === 0
        ? ['pueue', ...args]
        : ['env', ...unset.flatMap((name) => ['-u', name]), 'pueue', ...args];
    const result = this.runner(command);
    if (result.code === 127) {
      throw new PueueUnavailable(
        `pueue could not run (${result.stderr.trim()}); install Pueue and start its daemon with pueued -d`,
      );
    }
    if (result.code !== 0) {
      const detail = (result.stderr.trim() || result.stdout.trim())
        .split('\n')
        .slice(-2)
        .join(' | ');
      throw new PueueUnavailable(
        `pueue ${args[0] ?? ''} failed (exit ${result.code}): ${detail}. Is the daemon running? Start it with pueued -d`,
      );
    }
    return result.stdout;
  }

  tasks(): PueueTask[] {
    return parseStatus(this.checked(['status', '--json']));
  }

  /** Create `group` unless it exists, and lift its limit: a dev server never finishes. */
  ensureGroup(group: string): void {
    if (!parseGroups(this.checked(['status', '--json'])).includes(group)) {
      this.checked(['group', 'add', group]);
    }
    this.checked(['parallel', '--group', group, '0']);
  }

  /** Add `command` (a shell string Pueue runs with `sh -c`) and return its id. */
  addTask(options: {
    group: string;
    label: string;
    workingDirectory: string;
    command: string;
    environment: Readonly<Record<string, string | undefined>>;
  }): number {
    const output = this.checked(
      [
        'add',
        '--group',
        options.group,
        '--label',
        options.label,
        '--working-directory',
        options.workingDirectory,
        '--print-task-id',
        '--',
        options.command,
      ],
      secretNames(options.environment),
    );
    const id = Number.parseInt(output.trim(), 10);
    if (!Number.isInteger(id) || id < 0) {
      throw new PueueUnavailable(
        `pueue add printed ${JSON.stringify(output.trim())}, not a task id`,
      );
    }
    return id;
  }

  /** Without `signal`, Pueue's hard kill of the task and its children; with one, that signal only. */
  kill(id: number, signal?: 'SIGTERM'): void {
    this.checked(
      signal === undefined ? ['kill', String(id)] : ['kill', '--signal', signal, String(id)],
    );
  }

  remove(id: number): void {
    this.checked(['remove', String(id)]);
  }

  log(id: number, lines: number): string {
    return this.checked(['log', String(id), '--lines', String(lines)]);
  }
}
