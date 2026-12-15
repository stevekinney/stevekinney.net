import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'bun:test';

import { findEagerClientFiles, readClientManifest } from './client-chunks.ts';
import {
  countFilesIfDirectoryExists,
  directoryContainsMatchingFile,
  getLargestFile,
} from './inspect-website-output.ts';

const temporaryDirectories: string[] = [];

const createTemporaryDirectory = async (): Promise<string> => {
  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'build-report-'));
  temporaryDirectories.push(temporaryDirectory);
  return temporaryDirectory;
};

const writeTextFile = async (filePath: string, contents: string): Promise<void> => {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, contents, 'utf8');
};

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((temporaryDirectory) => rm(temporaryDirectory, { recursive: true, force: true })),
  );
});

describe('build report output discovery', () => {
  test('is false for an existing output directory that holds no html files', async () => {
    const temporaryDirectory = await createTemporaryDirectory();
    const buildRoot = path.join(temporaryDirectory, 'build');

    await writeTextFile(path.join(buildRoot, 'assets', 'styles.css'), 'body {}');

    expect(
      await directoryContainsMatchingFile(buildRoot, (filePath) => filePath.endsWith('.html')),
    ).toBe(false);
  });

  test('is false when the output directory is absent', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    expect(
      await directoryContainsMatchingFile(path.join(temporaryDirectory, 'build'), () => true),
    ).toBe(false);
  });

  test('is true when the output directory holds an html file in a subdirectory', async () => {
    const temporaryDirectory = await createTemporaryDirectory();
    const buildRoot = path.join(temporaryDirectory, 'build');

    await writeTextFile(path.join(buildRoot, 'courses', 'index.html'), '<html></html>');

    expect(
      await directoryContainsMatchingFile(buildRoot, (filePath) => filePath.endsWith('.html')),
    ).toBe(true);
  });

  test('returns zero instead of throwing when a build output directory is missing', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    expect(
      await countFilesIfDirectoryExists(path.join(temporaryDirectory, 'missing'), () => true),
    ).toBe(0);
  });

  test('counts html files recursively inside an existing output directory', async () => {
    const temporaryDirectory = await createTemporaryDirectory();
    const outputRoot = path.join(temporaryDirectory, 'build');

    await writeTextFile(path.join(outputRoot, 'index.html'), '<html></html>');
    await writeTextFile(path.join(outputRoot, 'courses', 'testing.html'), '<html></html>');
    await writeTextFile(path.join(outputRoot, 'assets', 'styles.css'), 'body {}');

    expect(
      await countFilesIfDirectoryExists(outputRoot, (filePath) => filePath.endsWith('.html')),
    ).toBe(2);
  });
});

describe('getLargestFile', () => {
  test('returns bytes and gzipBytes for the largest matching file', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    await writeTextFile(path.join(temporaryDirectory, 'small.js'), 'console.log(1);');
    await writeTextFile(
      path.join(temporaryDirectory, 'large.js'),
      'console.log(' + 'x'.repeat(1000) + ');',
    );

    const result = await getLargestFile(temporaryDirectory, (filePath) => filePath.endsWith('.js'));

    expect(result).not.toBeNull();
    expect(typeof result?.bytes).toBe('number');
    expect(result!.bytes).toBeGreaterThan(0);
    expect(typeof result?.gzipBytes).toBe('number');
    expect(result!.gzipBytes).toBeGreaterThan(0);
    expect(result!.gzipBytes).toBeLessThan(result!.bytes);
    expect(result!.path).toContain('large.js');
  });

  test('returns null when the directory contains no matching files', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    await writeTextFile(path.join(temporaryDirectory, 'styles.css'), 'body {}');

    const result = await getLargestFile(temporaryDirectory, (filePath) => filePath.endsWith('.js'));

    expect(result).toBeNull();
  });

  test('largestEnhancementChunk is null when the enhancements directory does not exist', async () => {
    // The directoryExists guard in inspectWebsiteOutput yields null for the
    // largestEnhancementChunk field when the directory is absent. Simulate the
    // same guard logic directly so it can be tested with a temp path.
    const temporaryDirectory = await createTemporaryDirectory();
    const absentDirectory = path.join(temporaryDirectory, 'nonexistent');
    const { directoryExists } = await import('../content-paths.ts');

    const largestEnhancementChunk = (await directoryExists(absentDirectory))
      ? await getLargestFile(absentDirectory, (filePath) => filePath.endsWith('.js'))
      : null;

    expect(largestEnhancementChunk).toBeNull();
  });
});

describe('findEagerClientFiles', () => {
  test('keeps entries and their static imports, and leaves out chunks only reached by import()', () => {
    const eager = findEagerClientFiles({
      'app.js': { file: 'entry/app.js', isEntry: true, imports: ['_shared.js'] },
      'nodes/1.js': {
        file: 'nodes/1.js',
        isEntry: true,
        imports: ['_shared.js', '_layout.js'],
        dynamicImports: ['editor.svelte'],
      },
      '_shared.js': { file: 'chunks/shared.js' },
      '_layout.js': { file: 'chunks/layout.js', imports: ['_shared.js'] },
      'editor.svelte': { file: 'chunks/editor.js', isDynamicEntry: true, imports: ['_vendor.js'] },
      '_vendor.js': { file: 'chunks/vendor.js' },
    });

    expect([...eager].sort()).toEqual([
      'chunks/layout.js',
      'chunks/shared.js',
      'entry/app.js',
      'nodes/1.js',
    ]);
  });

  test('counts a chunk as eager when any entry imports it statically, even if another loads it lazily', () => {
    const eager = findEagerClientFiles({
      'nodes/1.js': { file: 'nodes/1.js', isEntry: true, dynamicImports: ['_shared.js'] },
      'nodes/2.js': { file: 'nodes/2.js', isEntry: true, imports: ['_shared.js'] },
      '_shared.js': { file: 'chunks/shared.js' },
    });

    expect(eager.has('chunks/shared.js')).toBe(true);
  });
});

describe('readClientManifest', () => {
  test('returns null when the manifest file does not exist', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    expect(await readClientManifest(path.join(temporaryDirectory, 'manifest.json'))).toBeNull();
  });

  test('parses a manifest that exists', async () => {
    const temporaryDirectory = await createTemporaryDirectory();
    const manifestPath = path.join(temporaryDirectory, 'manifest.json');
    await writeTextFile(manifestPath, JSON.stringify({ a: { file: 'a.js', isEntry: true } }));

    expect(await readClientManifest(manifestPath)).toEqual({ a: { file: 'a.js', isEntry: true } });
  });

  test('throws on invalid JSON instead of treating the manifest as absent', async () => {
    const temporaryDirectory = await createTemporaryDirectory();
    const manifestPath = path.join(temporaryDirectory, 'manifest.json');
    await writeTextFile(manifestPath, '{ not json');

    await expect(readClientManifest(manifestPath)).rejects.toThrow('not valid JSON');
  });

  test('throws when the manifest path cannot be read as a file', async () => {
    const temporaryDirectory = await createTemporaryDirectory();

    await expect(readClientManifest(temporaryDirectory)).rejects.toThrow('Could not read');
  });
});
