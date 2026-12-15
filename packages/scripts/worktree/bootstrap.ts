#!/usr/bin/env bun
/**
 * Make a new checkout usable: confirm it is this repository and install its locked dependencies.
 * Worktrunk's `pre-start` hook (`.config/wt.toml`) runs it, so `wt switch --create` returns an
 * installed checkout; for a worktree made any other way, run it yourself.
 *
 *   bun packages/scripts/worktree/bootstrap.ts [<checkout>]
 *
 * It is finite and repeatable: it starts no server (`dev.ts start` does that on request), copies
 * nothing from another checkout, and a second run only re-checks the install. It runs before
 * `node_modules` exists, so it imports nothing but Node's built-in modules.
 *
 * Exit codes: 0 ready, 1 not this repository or the install failed, 2 invalid usage.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const MANIFEST_NAME = 'stevekinney.net-monorepo';

interface Manifest {
  name?: unknown;
  packageManager?: unknown;
}

function readManifest(checkout: string): Manifest | string {
  const path = join(checkout, 'package.json');
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return typeof value === 'object' && value !== null
      ? (value as Manifest)
      : `${path} is not an object`;
  } catch (error) {
    return `could not read ${path}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Why `manifest` is not this repository's, or `undefined`. */
export function manifestProblem(manifest: Manifest | string): string | undefined {
  if (typeof manifest === 'string') return manifest;
  return manifest.name === MANIFEST_NAME
    ? undefined
    : `package.json names ${JSON.stringify(manifest.name)}, not "${MANIFEST_NAME}"`;
}

/** A warning when the running Bun is not the pinned one: a frozen install can pass on the wrong one. */
export function runtimeWarning(manifest: Manifest, running: string): string | undefined {
  const pinned =
    typeof manifest.packageManager === 'string' && manifest.packageManager.startsWith('bun@')
      ? manifest.packageManager.slice('bun@'.length)
      : undefined;
  if (pinned === undefined || pinned === running) return undefined;
  return `Warning: this is Bun ${running}, and package.json pins bun@${pinned}.`;
}

if (import.meta.main) {
  const [target, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || target?.startsWith('--') === true) {
    console.error('Usage: bun packages/scripts/worktree/bootstrap.ts [<checkout>]');
    process.exit(2);
  }
  const checkout = resolve(target ?? process.cwd());
  const manifest = readManifest(checkout);
  const problem = manifestProblem(manifest);
  if (problem !== undefined || typeof manifest === 'string') {
    console.error(`Not bootstrapping: ${problem ?? 'unreadable package.json'}.`);
    process.exit(1);
  }
  const warning = runtimeWarning(manifest, Bun.version);
  if (warning !== undefined) console.error(warning);
  console.log(`Installing locked dependencies in ${checkout}`);
  const install = spawnSync(process.execPath, ['install', '--frozen-lockfile'], {
    cwd: checkout,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (install.status !== 0) {
    console.error(`bun install --frozen-lockfile exited ${install.status ?? install.signal}.`);
    process.exit(1);
  }
  console.log('Ready. Start the dev server with: bun run dev:worktree start --wait');
}
