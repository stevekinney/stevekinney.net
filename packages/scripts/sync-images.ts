#!/usr/bin/env bun
import path from 'node:path';
import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';
import { discoverAllImages } from '@stevekinney/utilities/image-discovery';
import {
  SELF_PORTRAIT,
  createEmptyImageManifest,
  linkedVariantKeys,
  normalizeImageManifest,
} from '@stevekinney/utilities/image-manifest';
import { writeFormattedJson } from '@stevekinney/utilities/write-formatted-json';
import {
  MANIFEST_PATH,
  MARKDOWN_PATTERNS,
  REPOSITORY_ROOT,
  mapWithConcurrency,
} from './image-repository.ts';
import { readImageManifest } from './image-sources.ts';
import {
  ImageStorageError,
  assertImageStorageAccess,
  ensureImageVariant,
  imageObjectExists,
  putImageObject,
} from './image-storage.ts';
import { SourceTooWideError, processImage, type EnsureObject } from './sync-image.ts';

// Every upload is a wrangler process, so this stays well below the sharp-only limit it replaced.
const CONCURRENCY = 4;
// Each new variant is an image transformation on the host; a few at a time is enough.
const VARIANT_CONCURRENCY = 4;

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
// Unchanged images are skipped without a request, so sources uploaded before the source object
// existed need one deliberate pass that checks every entry.
const backfillSources = args.includes('--backfill-sources');
// Variants are rendered for new and changed images only; this renders every entry's.
const backfillVariants = args.includes('--backfill-variants');
// Unchanged images keep their manifest entry, so a change to the AVIF widths or the placeholder
// settings reaches them only through this: it describes every image on disk again.
const rebuild = args.includes('--rebuild');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Checked once, and only when there is something to write: an unchanged repository needs no login. */
let storageAccess: Promise<void> | undefined;
const requireStorageAccess = (): Promise<void> => (storageAccess ??= assertImageStorageAccess());

/**
 * Upload an object unless the public host already serves it. Keys are content-addressed, so an
 * existing object is the same object. Returns the number of uploads (made, or needed in a dry run).
 */
const ensureObject: EnsureObject = async (objectKey, contentType, body) => {
  if (await imageObjectExists(objectKey)) return 0;

  if (dryRun) {
    console.log(`  [dry-run] Would upload: ${objectKey}`);
    return 1;
  }

  await requireStorageAccess();
  await putImageObject(objectKey, await body(), contentType);
  console.log(`  Uploaded: ${objectKey}`);
  return 1;
};

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const main = async (): Promise<void> => {
  console.log('Discovering image references...');
  const { images: allImages, missing } = await discoverAllImages(
    MARKDOWN_PATTERNS,
    REPOSITORY_ROOT,
  );
  console.log(`Found ${allImages.size} referenced images on disk.`);

  console.log('Loading existing manifest...');
  // Treating an unreadable manifest as empty would re-upload every image, so this refuses instead.
  const existingManifest = await readImageManifest(MANIFEST_PATH, { createIfMissing: true });
  const existingCount = Object.keys(existingManifest.images).length;
  console.log(`Existing manifest has ${existingCount} entries.`);

  console.log('Processing images...');
  const sources = [...allImages.values()];
  const tooWide: SourceTooWideError[] = [];
  const processed = await mapWithConcurrency(sources, CONCURRENCY, async (source) => {
    try {
      return await processImage(
        source,
        existingManifest,
        { backfillSources, rebuild },
        ensureObject,
      );
    } catch (error) {
      if (!(error instanceof SourceTooWideError)) throw error;
      tooWide.push(error);
      return undefined;
    }
  });
  if (tooWide.length > 0) {
    console.error(
      `\n${tooWide.length} source image(s) are too wide, so the manifest was not written:`,
    );
    for (const error of tooWide.sort((a, b) =>
      compareByCodeUnit(a.repositoryRelativePath, b.repositoryRelativePath),
    ))
      console.error(`  - ${error.message}`);
    process.exitCode = 1;
    return;
  }
  const results = processed.filter((result) => result !== undefined);

  // Build new manifest
  const newManifest = createEmptyImageManifest();

  // Image files are not in git, so a referenced image can be absent here and still published.
  // Its entry is kept as it is: only a Markdown reference going away removes an entry.
  const unknownReferences: string[] = [];
  let keptWithoutFile = 0;
  for (const reference of missing) {
    const key = reference.repositoryRelativePath;
    const existingEntry = key ? existingManifest.images[key] : undefined;
    if (key && existingEntry) {
      newManifest.images[key] = existingEntry;
      keptWithoutFile++;
    } else {
      unknownReferences.push(
        `${reference.imageUrl} (referenced from ${path.relative(REPOSITORY_ROOT, reference.markdownFile)})`,
      );
    }
  }
  let totalUploaded = 0;
  let totalSkipped = 0;
  let totalProcessed = 0;

  for (const result of results) {
    newManifest.images[result.key] = result.entry;
    totalUploaded += result.uploaded;
    if (result.skipped) totalSkipped++;
    else totalProcessed++;
  }

  // Entries whose image no Markdown file references any more. Their objects stay in the bucket:
  // a source is the only copy of its file, so nothing here ever deletes one.
  const staleKeys = Object.keys(existingManifest.images).filter(
    (key) => !(key in newManifest.images),
  );

  if (staleKeys.length > 0) {
    console.log(`\nDropping ${staleKeys.length} stale manifest entries:`);
    for (const key of staleKeys) {
      console.log(`  - ${key}`);
    }
  }

  // Every published URL is a bucket key, and the bucket's own domain serves a key only when the
  // object exists. So each variant a page will link to is rendered now, before the manifest that
  // makes pages link to it is written.
  const variantKeys = backfillVariants
    ? [
        ...linkedVariantKeys(SELF_PORTRAIT.sourcePath, SELF_PORTRAIT, SELF_PORTRAIT.fallbackWidth),
        ...Object.entries(newManifest.images).flatMap(([key, entry]) =>
          linkedVariantKeys(key, entry),
        ),
      ]
    : results
        .filter((result) => !result.skipped)
        .flatMap((result) => linkedVariantKeys(result.key, result.entry));
  const unrendered: string[] = [];
  if (variantKeys.length > 0 && !dryRun) {
    console.log(`\nRendering ${variantKeys.length} image variant(s) through the image host...`);
    await mapWithConcurrency(variantKeys, VARIANT_CONCURRENCY, async (variantKey) => {
      if (!(await ensureImageVariant(variantKey))) unrendered.push(variantKey);
    });
  }
  if (unrendered.length > 0) {
    console.error(
      `\n${unrendered.length} image variant(s) could not be rendered, so the manifest was not written:`,
    );
    for (const variantKey of unrendered.sort()) console.error(`  - ${variantKey}`);
    console.error(
      '\nThe image host could not transform these (the monthly Images allowance may be spent). Run `bun images:sync` again later.',
    );
    process.exitCode = 1;
    return;
  }

  // Write manifest
  if (dryRun) {
    console.log(
      '\n[dry-run] Would write manifest with',
      Object.keys(newManifest.images).length,
      'entries.',
    );
  } else {
    await writeFormattedJson(MANIFEST_PATH, normalizeImageManifest(newManifest));
    console.log(`\nWrote manifest with ${Object.keys(newManifest.images).length} entries.`);
  }

  // Summary
  console.log('\n--- Summary ---');
  console.log(`  Processed: ${totalProcessed}`);
  console.log(`  Uploaded:  ${totalUploaded} objects`);
  console.log(
    `  Variants:  ${dryRun ? `${variantKeys.length} to render` : `${variantKeys.length} rendered or already stored`}`,
  );
  console.log(`  Skipped:   ${totalSkipped} (unchanged)`);
  console.log(`  Kept:      ${keptWithoutFile} (published, file not on disk)`);
  console.log(`  Pruned:    ${staleKeys.length} stale entries`);
  if (dryRun) console.log('  (dry run — no changes made)');

  if (unknownReferences.length > 0) {
    console.error(
      `\n${unknownReferences.length} referenced image(s) are neither on disk nor in the manifest:`,
    );
    for (const reference of unknownReferences) console.error(`  - ${reference}`);
    process.exitCode = 1;
  }
};

try {
  await main();
} catch (error) {
  if (!(error instanceof ImageStorageError)) throw error;
  console.error(error.message);
  process.exit(1);
}
