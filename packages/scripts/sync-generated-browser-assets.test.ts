import { afterEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { syncGeneratedAssets } from './sync-generated-browser-assets.ts';

const digest = (content: string): string => createHash('sha256').update(content).digest('hex');

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

test('sync copies only metadata-listed enhancement files into adapter outputs', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  const buildRoot = path.join(root, 'build');
  const targetPath = path.join(buildRoot, 'generated/content-enhancements');
  await mkdir(sourceDirectory, { recursive: true });
  await mkdir(buildRoot, { recursive: true });
  await writeFile(path.join(sourceDirectory, 'content-enhancements.js'), 'current');
  await writeFile(path.join(sourceDirectory, 'chunk-current.js'), 'chunk');
  await writeFile(path.join(sourceDirectory, 'chunk-stale.js'), 'stale');
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({
      hash: 'hash',
      files: {
        'chunk-current.js': digest('chunk'),
        'content-enhancements.js': digest('current'),
      },
    })}\n`,
  );

  await syncGeneratedAssets(sourceDirectory, buildRoot);

  await expect(readdir(targetPath).then((files) => files.sort())).resolves.toEqual([
    'chunk-current.js',
    'content-enhancements.js',
  ]);
});

test('sync rejects path-like metadata filenames', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  const buildRoot = path.join(root, 'build');
  await mkdir(sourceDirectory, { recursive: true });
  await mkdir(buildRoot, { recursive: true });
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({ hash: 'hash', files: { '../escape.js': digest('escape') } })}
`,
  );

  await expect(syncGeneratedAssets(sourceDirectory, buildRoot)).rejects.toThrow(
    'Invalid generated enhancement filename',
  );
});

test('sync fails when the static output is missing', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  await mkdir(sourceDirectory, { recursive: true });
  await writeFile(path.join(sourceDirectory, 'content-enhancements.js'), 'current');
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({ hash: 'hash', files: { 'content-enhancements.js': digest('current') } })}\n`,
  );

  await expect(syncGeneratedAssets(sourceDirectory, path.join(root, 'build'))).rejects.toThrow(
    'Static adapter output is missing',
  );
});

test('sync overwrites changed files in place, keeps unrelated files and removes stale ones', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  const buildRoot = path.join(root, 'build');
  const targetPath = path.join(buildRoot, 'generated/content-enhancements');
  await mkdir(sourceDirectory, { recursive: true });
  await mkdir(targetPath, { recursive: true });
  await writeFile(path.join(sourceDirectory, 'content-enhancements.js'), 'new');
  await writeFile(path.join(targetPath, 'content-enhancements.js'), 'old');
  await writeFile(path.join(targetPath, 'chunk-stale.js'), 'stale');
  await writeFile(path.join(buildRoot, 'index.html'), 'page');
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({ hash: 'hash', files: { 'content-enhancements.js': digest('new') } })}\n`,
  );

  await syncGeneratedAssets(sourceDirectory, buildRoot);

  await expect(readdir(targetPath)).resolves.toEqual(['content-enhancements.js']);
  await expect(readFile(path.join(targetPath, 'content-enhancements.js'), 'utf8')).resolves.toBe(
    'new',
  );
  await expect(readFile(path.join(buildRoot, 'index.html'), 'utf8')).resolves.toBe('page');
});

test('sync rejects invalid metadata digests before adapter outputs are touched', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  const buildRoot = path.join(root, 'build');
  const targetPath = path.join(buildRoot, 'generated/content-enhancements');
  await mkdir(sourceDirectory, { recursive: true });
  await mkdir(targetPath, { recursive: true });
  await writeFile(path.join(sourceDirectory, 'content-enhancements.js'), 'current');
  await writeFile(path.join(targetPath, 'old.js'), 'old adapter output');
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({ hash: 'hash', files: { 'content-enhancements.js': 'not-a-digest' } })}
`,
  );

  await expect(syncGeneratedAssets(sourceDirectory, buildRoot)).rejects.toThrow();
  await expect(readFile(path.join(targetPath, 'old.js'), 'utf8')).resolves.toBe(
    'old adapter output',
  );
});

test('sync rejects corrupt source chunks before adapter outputs are touched', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-generated-assets-'));
  directories.push(root);
  const sourceDirectory = path.join(root, 'source');
  const buildRoot = path.join(root, 'build');
  const targetPath = path.join(buildRoot, 'generated/content-enhancements');
  await mkdir(sourceDirectory, { recursive: true });
  await mkdir(targetPath, { recursive: true });
  await writeFile(path.join(sourceDirectory, 'content-enhancements.js'), 'corrupt');
  await writeFile(path.join(targetPath, 'old.js'), 'old adapter output');
  await writeFile(
    path.join(sourceDirectory, '.build-metadata.json'),
    `${JSON.stringify({
      hash: 'hash',
      files: { 'content-enhancements.js': digest('expected') },
    })}
`,
  );

  await expect(syncGeneratedAssets(sourceDirectory, buildRoot)).rejects.toThrow(
    'Generated enhancement digest mismatch',
  );
  await expect(readFile(path.join(targetPath, 'old.js'), 'utf8')).resolves.toBe(
    'old adapter output',
  );
});
