#!/usr/bin/env bun
/**
 * Proves the bucket holds the source of every image in the manifest: each source object is
 * downloaded and hashed, and compared byte for byte with the local file when there is one. Also
 * reports media files git tracks that the manifest does not cover, since those have no copy in
 * the bucket. Needs no credential. Reads the source objects without changing anything, but the
 * variant check is not read-only: it asks the image host for each variant, and the host renders
 * and stores one that is missing. A missing variant is therefore repaired as it is found, and still
 * reported as missing only when the host cannot render it. The host has no way to answer "is it
 * stored?" without rendering, and the bucket's own domain must not be asked, because it caches a
 * not-found answer for hours.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { ALL_ASSET_EXTENSIONS } from '@stevekinney/utilities/image-discovery';
import { SELF_PORTRAIT, linkedVariantKeys } from '@stevekinney/utilities/image-manifest';

import { MANIFEST_PATH, REPOSITORY_ROOT, mapWithConcurrency } from './image-repository.ts';
import { readIfPresent, readImageManifest, verifySource } from './image-sources.ts';
import { ImageStorageError, ensureImageVariant, fetchImageObject } from './image-storage.ts';

const CONTENT_DIRECTORIES = ['writing', 'courses', 'projects'];
// Formats the pipeline does not publish but that are still media someone would miss.
const TRACKED_MEDIA_EXTENSIONS = new Set([...ALL_ASSET_EXTENSIONS, '.tiff', '.tif', '.mov']);
const CONCURRENCY = 6;

const trackedMediaFiles = (): string[] => {
  const result = spawnSync('git', ['ls-files', '-z', '--', ...CONTENT_DIRECTORIES], {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) throw new ImageStorageError(`git ls-files failed:\n${result.stderr}`);
  return result.stdout
    .split('\0')
    .filter((file) => TRACKED_MEDIA_EXTENSIONS.has(path.extname(file).toLowerCase()));
};

const main = async (): Promise<void> => {
  const manifest = await readImageManifest(MANIFEST_PATH);
  const entries = Object.entries(manifest.images);
  console.log(`Verifying the source of ${entries.length} manifest entries...`);

  let comparedWithLocalFile = 0;
  const problems: string[] = [];

  await mapWithConcurrency(entries, CONCURRENCY, async ([sourcePath, entry]) => {
    const localBytes = await readIfPresent(path.resolve(REPOSITORY_ROOT, sourcePath));
    const result = await verifySource(sourcePath, entry, localBytes, fetchImageObject);
    switch (result.status) {
      case 'verified':
        if (result.comparedWithLocalFile) comparedWithLocalFile++;
        break;
      case 'missing-from-storage':
        problems.push(`${sourcePath}: no source object in the bucket`);
        break;
      case 'storage-differs-from-manifest':
        problems.push(
          `${sourcePath}: the bucket's source (${result.storedDigest.slice(0, 16)}) is not the file the manifest describes (${entry.hash})`,
        );
        break;
      case 'local-differs-from-manifest':
        problems.push(
          `${sourcePath}: the local file (${result.localDigest.slice(0, 16)}) is not the file the manifest describes (${entry.hash})`,
        );
        break;
    }
  });

  // Every variant a page links to must be in the bucket, because the bucket's own domain cannot
  // render one. Asking the image host for a variant renders and stores it when it is missing.
  const variantKeys = [
    ...linkedVariantKeys(SELF_PORTRAIT.sourcePath, SELF_PORTRAIT, SELF_PORTRAIT.fallbackWidth),
    ...entries.flatMap(([sourcePath, entry]) => linkedVariantKeys(sourcePath, entry)),
  ];
  console.log(
    `Checking ${variantKeys.length} image variants (the host renders any that is missing)...`,
  );
  const unrendered: string[] = [];
  await mapWithConcurrency(variantKeys, CONCURRENCY, async (variantKey) => {
    if (!(await ensureImageVariant(variantKey))) unrendered.push(variantKey);
  });

  const uncovered = trackedMediaFiles().filter((file) => !(file in manifest.images));

  if (problems.length > 0) {
    console.error(`\n${problems.length} source(s) could not be verified:`);
    for (const problem of problems.sort()) console.error(`  - ${problem}`);
    console.error('\nRun `bun images:sync --backfill-sources` to upload missing sources.');
  }
  if (uncovered.length > 0) {
    console.error(
      `\n${uncovered.length} tracked media file(s) have no manifest entry, so no copy in the bucket:`,
    );
    for (const file of uncovered) console.error(`  - ${file}`);
  }
  if (unrendered.length > 0) {
    console.error(`\n${unrendered.length} image variant(s) are not in the bucket:`);
    for (const variantKey of unrendered.sort()) console.error(`  - ${variantKey}`);
    console.error('\nRun `bun images:sync --backfill-variants` to render them.');
  }
  if (problems.length > 0 || uncovered.length > 0 || unrendered.length > 0) process.exit(1);

  console.log(
    `Verified ${entries.length} sources (${comparedWithLocalFile} matched a local file byte for byte) and ${variantKeys.length} variants.`,
  );
};

try {
  await main();
} catch (error) {
  if (!(error instanceof ImageStorageError)) throw error;
  console.error(error.message);
  process.exit(1);
}
