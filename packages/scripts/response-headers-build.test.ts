import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { renderHeadersFile } from '@stevekinney/utilities/response-headers';

import { findExtensionlessFiles, writeResponseHeaders } from './response-headers-build.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

const createBuildRoot = async (files: string[]): Promise<string> => {
  const buildRoot = await mkdtemp(path.join(tmpdir(), 'response-headers-'));
  directories.push(buildRoot);
  for (const file of files) {
    await mkdir(path.dirname(path.join(buildRoot, file)), { recursive: true });
    await writeFile(path.join(buildRoot, file), '');
  }
  return buildRoot;
};

test('writes the generated policy over any copied _headers file', async () => {
  const buildRoot = await createBuildRoot([
    'index.html',
    '_headers',
    '_redirects',
    'writing/rss',
    '.well-known/traffic-advice',
  ]);

  await writeResponseHeaders(buildRoot);

  expect(await readFile(path.join(buildRoot, '_headers'), 'utf8')).toBe(renderHeadersFile());
});

test('finds extensionless files but not the host configuration files', async () => {
  const buildRoot = await createBuildRoot([
    'index.html',
    '_headers',
    '_redirects',
    'writing/rss',
    'nested/_headers',
  ]);

  expect(await findExtensionlessFiles(buildRoot)).toEqual(['/nested/_headers', '/writing/rss']);
});

test('fails the build on an extensionless file with no Content-Type rule', async () => {
  const buildRoot = await createBuildRoot(['index.html', 'writing/rss', 'feeds/everything']);

  await expect(writeResponseHeaders(buildRoot)).rejects.toThrow('/feeds/everything');
});

test('fails when the static adapter output is missing', async () => {
  const buildRoot = await createBuildRoot([]);

  await expect(writeResponseHeaders(path.join(buildRoot, 'missing'))).rejects.toThrow(
    'Static adapter output is missing',
  );
});
