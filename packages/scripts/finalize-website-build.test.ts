import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { finalizeWebsiteBuild } from './finalize-website-build.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

test('twins and headers are written after the bundle is synced, and no temporary file remains', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'finalize-build-'));
  directories.push(root);
  const buildRoot = path.join(root, 'build');
  await mkdir(buildRoot, { recursive: true });
  await writeFile(
    path.join(buildRoot, 'index.html'),
    '<html><head><title>Home</title></head><body><main><h1>Home</h1><p>Hello.</p></main></body></html>',
  );

  // The default source is the real generated bundle, which the worktree has built.
  await finalizeWebsiteBuild(buildRoot);

  const entries = (await readdir(buildRoot)).sort();
  expect(entries).toEqual(['_headers', 'generated', 'index.html', 'index.md']);
  expect((await readFile(path.join(buildRoot, '_headers'), 'utf8')).length).toBeGreaterThan(0);
  expect(
    (await readdir(path.join(buildRoot, 'generated/content-enhancements'))).length,
  ).toBeGreaterThan(0);
});
