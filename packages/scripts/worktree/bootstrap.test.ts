import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MANIFEST_NAME, manifestProblem, runtimeWarning } from './bootstrap.ts';

const repositoryManifest = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', '..', '..', 'package.json'), 'utf8'),
) as { name: string; packageManager: string };

test('the repository’s own package.json passes the manifest check', () => {
  expect(repositoryManifest.name).toBe(MANIFEST_NAME);
  expect(manifestProblem(repositoryManifest)).toBeUndefined();
});

test('another repository’s manifest, or an unreadable one, is refused', () => {
  expect(manifestProblem({ name: 'something-else' })).toContain('something-else');
  expect(manifestProblem('could not read package.json')).toBe('could not read package.json');
});

test('warns only when the running Bun is not the pinned one', () => {
  const pinned = repositoryManifest.packageManager.replace('bun@', '');
  expect(runtimeWarning(repositoryManifest, pinned)).toBeUndefined();
  expect(runtimeWarning(repositoryManifest, '0.0.1')).toContain(pinned);
});
