#!/usr/bin/env bun
/**
 * Restores image source files from the bucket to the paths the manifest lists them under.
 *
 *   bun images:pull                         every image
 *   bun images:pull courses/figma writing   only images under these paths
 *   bun images:pull --output-directory /tmp/images
 *
 * Existing files are never overwritten. Read-only against the bucket; needs no credential.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mapWithConcurrency, pullSource, readImageManifest } from './image-sources.ts';
import { ImageStorageError, fetchImageObject } from './image-storage.ts';

const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST_PATH = path.resolve(REPOSITORY_ROOT, 'image-manifest.json');
const CONCURRENCY = 6;

const parseArguments = (args: string[]): { outputDirectory: string; prefixes: string[] } => {
  const prefixes: string[] = [];
  let outputDirectory = REPOSITORY_ROOT;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--output-directory') {
      const value = args[++index];
      if (!value) throw new ImageStorageError('--output-directory needs a path.');
      outputDirectory = path.resolve(value);
    } else if (argument.startsWith('--')) {
      throw new ImageStorageError(`Unknown option ${argument}.`);
    } else {
      prefixes.push(argument.replace(/\/+$/, ''));
    }
  }
  return { outputDirectory, prefixes };
};

const main = async (): Promise<void> => {
  const { outputDirectory, prefixes } = parseArguments(process.argv.slice(2));
  const manifest = await readImageManifest(MANIFEST_PATH);
  const entries = Object.entries(manifest.images).filter(
    ([sourcePath]) =>
      prefixes.length === 0 ||
      prefixes.some((prefix) => sourcePath === prefix || sourcePath.startsWith(`${prefix}/`)),
  );
  console.log(`Pulling ${entries.length} image(s) into ${outputDirectory}...`);

  const counts = { written: 0, 'already-present': 0 };
  const differing: string[] = [];
  const failures: string[] = [];

  await mapWithConcurrency(entries, CONCURRENCY, async ([sourcePath, entry]) => {
    const targetPath = path.resolve(outputDirectory, sourcePath);
    const { status } = await pullSource(sourcePath, entry, targetPath, fetchImageObject);
    if (status === 'written' || status === 'already-present') counts[status]++;
    else if (status === 'local-differs-from-manifest') differing.push(sourcePath);
    else if (status === 'missing-from-storage') {
      failures.push(`${sourcePath}: no source object in the bucket`);
    } else failures.push(`${sourcePath}: the bucket's source does not match the manifest hash`);
  });

  console.log(`Wrote ${counts.written}; ${counts['already-present']} already present.`);
  if (differing.length > 0) {
    console.warn(
      `\n${differing.length} local file(s) differ from the manifest and were left alone:`,
    );
    for (const sourcePath of differing.sort()) console.warn(`  - ${sourcePath}`);
    console.warn('Run `bun images:sync` if these are edits, or delete them and pull again.');
  }
  if (failures.length > 0) {
    console.error(`\n${failures.length} image(s) could not be pulled:`);
    for (const failure of failures.sort()) console.error(`  - ${failure}`);
    process.exit(1);
  }
};

try {
  await main();
} catch (error) {
  if (!(error instanceof ImageStorageError)) throw error;
  console.error(error.message);
  process.exit(1);
}
