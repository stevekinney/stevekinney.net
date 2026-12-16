#!/usr/bin/env bun
import path from 'node:path';

import { repositoryRoot, websiteRoutesRoot } from './content-paths.ts';
import { CONTENT_HISTORY_PATHSPEC } from './content-repository/git-history.ts';
import { listDatedPagePathspec } from './content-repository/page-dates.ts';

async function git(root: string, argumentsList: string[]): Promise<string> {
  const child = Bun.spawn(['git', ...argumentsList], { cwd: root, stdout: 'pipe', stderr: 'pipe' });
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`Cannot prepare content history: ${error.trim()}`);
  return output.trim();
}

/**
 * The newest commit the content history can see. `collectContentHistory` reads only Markdown and
 * TOML changes (the same pathspec and history options as its change log), and `collectPageDates`
 * reads the source folders of the pages that have no Markdown (`listDatedPagePathspec`), so a
 * commit that touches none of them leaves its result unchanged. Keying the cache on this commit
 * rather than `HEAD` lets other code-only commits keep the same Turbo hashes. A repository with no
 * such commit falls back to `HEAD`.
 *
 * `--sparse` is what the change log uses, and it lists every commit, so the first commit with a
 * raw change line is found by reading the log until one appears, then stopping git.
 */
export async function resolveContentRevision(
  root = repositoryRoot,
  routesRoot = path.join(root, path.relative(repositoryRoot, websiteRoutesRoot)),
): Promise<string> {
  const datedPagePathspec = await listDatedPagePathspec(root, routesRoot);
  const child = Bun.spawn(
    [
      'git',
      'log',
      '--raw',
      '--no-abbrev',
      '--format=%H',
      '--full-history',
      '--sparse',
      '--diff-merges=first-parent',
      'HEAD',
      '--',
      ...CONTENT_HISTORY_PATHSPEC,
      ...datedPagePathspec,
    ],
    { cwd: root, stdout: 'pipe', stderr: 'pipe' },
  );
  const decoder = new TextDecoder();
  let pending = '';
  let commit = '';
  let found = '';
  const inspect = (line: string): void => {
    if (found || line === '') return;
    if (line.startsWith(':')) found = commit;
    else commit = line;
  };
  for await (const chunk of child.stdout) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    lines.forEach(inspect);
    if (found) break;
  }
  if (!found) inspect(pending);
  if (found) child.kill();
  const [error, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  if (!found && code !== 0) throw new Error(`Cannot prepare content history: ${error.trim()}`);
  return found || (await git(root, ['rev-parse', '--verify', 'HEAD^{commit}']));
}

/** Capture history before Turbo computes cache keys. Content dates need the full history. */
export async function runContentCommand(command: string[], root = repositoryRoot): Promise<number> {
  if (command.length === 0) throw new Error('Expected a command to run with content history.');
  if ((await git(root, ['rev-parse', '--is-shallow-repository'])) === 'true') {
    try {
      await git(root, ['fetch', '--unshallow', 'origin']);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Content dates require full history. The command "git fetch --unshallow origin" failed: ${detail}`,
        { cause: error },
      );
    }
  }
  const revision = await resolveContentRevision(root);
  // Turbo and the dev server are long-lived: pass a stop request on so the child shuts down
  // cleanly instead of being orphaned when this wrapper is the process that receives it. The
  // handlers go in before the spawn: installed after it, a stop request that arrived while the
  // child was already running would kill this wrapper with the default action and orphan it.
  const forwardedSignals = ['SIGINT', 'SIGTERM'] as const;
  type ForwardedSignal = (typeof forwardedSignals)[number];
  const spawned: { child?: ReturnType<typeof Bun.spawn> } = {};
  const pendingSignals: ForwardedSignal[] = [];
  const forward = (signal: ForwardedSignal) => (): void => {
    if (spawned.child) spawned.child.kill(signal);
    else pendingSignals.push(signal);
  };
  const handlers = forwardedSignals.map((signal) => [signal, forward(signal)] as const);
  for (const [signal, handler] of handlers) process.on(signal, handler);
  const child = Bun.spawn(command, {
    cwd: root,
    env: { ...process.env, CONTENT_GIT_REVISION: revision },
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  spawned.child = child;
  for (const signal of pendingSignals) child.kill(signal);
  try {
    return await child.exited;
  } finally {
    for (const [signal, handler] of handlers) process.off(signal, handler);
  }
}

if (import.meta.main) {
  try {
    process.exit(await runContentCommand(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
