#!/usr/bin/env bun
/**
 * The process a checkout's Pueue dev task runs (`exec bun packages/scripts/worktree/dev-server.ts`).
 * It does in one process what `bun dev` does through bun, Turbo and bunx, none of which pass SIGTERM
 * on: build the generated content the dev server needs, then start Vite directly on the checkout's
 * port (`ports.ts`) with `--strictPort`, record it in `tmp/worktree/dev-server.json`, and forward
 * SIGTERM and SIGINT to whichever step is running.
 *
 * The build runs in its own process group, which a signal reaches as a whole. Vite stays in this
 * process's group, so Pueue's hard kill reaches it too.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { findCheckout, portsFor } from './ports.ts';

/** Where the running server records itself; `dev.ts` reads it. Git ignores `tmp/`. */
export const RECORD_SEGMENTS = ['tmp', 'worktree', 'dev-server.json'] as const;

/** The tasks Turbo's `@stevekinney/website#dev` depends on (`turbo.json`). */
const PREREQUISITE_TASKS = [
  'content:build',
  'playgrounds:build',
  'content-enhancements:build',
  'open-graph:build',
];

const VITE_NODE_OPTIONS = '--import tsx --disable-warning=ExperimentalWarning';

function main(): void {
  const checkout = findCheckout();
  if (checkout === undefined) {
    console.error('dev-server: not inside a Git checkout.');
    process.exit(1);
  }
  const { root } = checkout;
  const ports = portsFor(checkout);
  const record = join(root, ...RECORD_SEGMENTS);
  const node = Bun.which('node');
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const turbo = join(root, 'node_modules', '.bin', 'turbo');
  if (node === null || !existsSync(vite) || !existsSync(turbo)) {
    console.error(
      'dev-server: node, or vite and turbo under node_modules, are missing. Run bun install --frozen-lockfile first.',
    );
    process.exit(1);
  }

  let current: ChildProcess | undefined;
  let currentIsGroup = false;
  let stopping = false;

  const forward = (signal: NodeJS.Signals): void => {
    stopping = true;
    const pid = current?.pid;
    if (pid === undefined) process.exit(0);
    try {
      if (currentIsGroup) process.kill(-pid, signal);
      else process.kill(pid, signal);
    } catch {
      // Already gone; its exit handler finishes up.
    }
  };
  process.on('SIGTERM', () => forward('SIGTERM'));
  process.on('SIGINT', () => forward('SIGINT'));

  const removeRecord = (): void => rmSync(record, { force: true });

  // The repository's own Turbo, through the wrapper that sets CONTENT_GIT_REVISION as `bun dev` does.
  console.log(`dev-server: building ${PREREQUISITE_TASKS.join(', ')}`);
  current = spawn(
    process.execPath,
    [
      join(root, 'packages', 'scripts', 'run-with-content-history.ts'),
      turbo,
      'run',
      ...PREREQUISITE_TASKS,
      '--filter=@stevekinney/scripts',
    ],
    { cwd: root, stdio: 'inherit', detached: true },
  );
  currentIsGroup = true;

  current.on('exit', (code, signal) => {
    if (stopping) process.exit(0);
    if (code !== 0) {
      console.error(`dev-server: the build exited ${code ?? signal}.`);
      process.exit(code ?? 1);
    }
    const url = `http://127.0.0.1:${ports.development}`;
    console.log(`dev-server: starting Vite at ${url}`);
    const server = spawn(
      node,
      [vite, 'dev', '--host', '127.0.0.1', '--port', String(ports.development), '--strictPort'],
      {
        cwd: join(root, 'applications', 'website'),
        stdio: 'inherit',
        env: { ...process.env, NODE_OPTIONS: VITE_NODE_OPTIONS },
      },
    );
    current = server;
    currentIsGroup = false;
    if (server.pid !== undefined) {
      mkdirSync(dirname(record), { recursive: true });
      writeFileSync(record, `${JSON.stringify({ url, pid: server.pid })}\n`);
    }
    server.on('exit', (serverCode, serverSignal) => {
      removeRecord();
      if (stopping) process.exit(0);
      console.error(`dev-server: Vite exited ${serverCode ?? serverSignal}.`);
      process.exit(serverCode ?? 1);
    });
  });
}

if (import.meta.main) main();
