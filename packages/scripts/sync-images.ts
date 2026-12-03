#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  AUDIO_EXTENSIONS,
  PDF_EXTENSIONS,
  discoverAllImages,
  type SourceImage,
} from '@stevekinney/utilities/image-discovery';
import {
  PUBLISHED_WIDTH,
  SELF_PORTRAIT,
  createEmptyImageManifest,
  linkedVariantKeys,
  normalizeImageManifest,
  parseImageManifest,
  sourceObjectKey,
  type ImageManifest,
  type ImageManifestEntry,
} from '@stevekinney/utilities/image-manifest';
import { writeFormattedJson } from '@stevekinney/utilities/write-formatted-json';
import { mapWithConcurrency } from './image-sources.ts';
import {
  ImageStorageError,
  assertImageStorageAccess,
  ensureImageVariant,
  imageObjectExists,
  putImageObject,
} from './image-storage.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST_PATH = path.resolve(REPOSITORY_ROOT, 'image-manifest.json');

const MARKDOWN_PATTERNS = ['writing/**/*.md', 'courses/**/*.md', 'projects/**/*.md'];
// Widths the site offers as AVIF. Each must be in VARIANT_WIDTHS (image-variants.ts): the image
// host refuses any other width, and `avifSourceSet` throws for one.
const TARGET_WIDTHS = [480, 960, PUBLISHED_WIDTH];
// Nothing wider is ever served, so a wider source is scaled down on disk before it is stored.
const MAXIMUM_SOURCE_WIDTH = 5120;
// Every upload is a wrangler process, so this stays well below the sharp-only limit it replaced.
const CONCURRENCY = 4;
// Each new variant is an image transformation on the host; a few at a time is enough.
const VARIANT_CONCURRENCY = 4;

const RASTERIZABLE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogv']);

const VIDEO_MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
};
const ATTACHMENT_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
};
const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const computeHash = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16);

const getExtension = (filePath: string): string => path.extname(filePath).toLowerCase();

/** Checked once, and only when there is something to write: an unchanged repository needs no login. */
let storageAccess: Promise<void> | undefined;
const requireStorageAccess = (): Promise<void> => (storageAccess ??= assertImageStorageAccess());

/**
 * Upload an object unless the public host already serves it. Keys are content-addressed, so an
 * existing object is the same object. Returns the number of uploads (made, or needed in a dry run).
 */
const ensureObject = async (
  objectKey: string,
  contentType: string,
  body: () => Buffer | Promise<Buffer>,
): Promise<number> => {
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
// Load existing manifest
// ---------------------------------------------------------------------------

const loadExistingManifest = async (): Promise<ImageManifest> => {
  let raw: string;
  try {
    raw = await readFile(MANIFEST_PATH, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return createEmptyImageManifest();
    throw error;
  }

  // Treating an unreadable manifest as empty would re-upload every image, so refuse instead.
  const manifest = parseImageManifest(JSON.parse(raw));
  if (!manifest) {
    throw new ImageStorageError(
      'image-manifest.json is not a valid manifest in the current format. Restore it from git before syncing.',
    );
  }
  return manifest;
};

// ---------------------------------------------------------------------------
// Process a single image
// ---------------------------------------------------------------------------

type ProcessResult = {
  key: string;
  entry: ImageManifestEntry;
  uploaded: number;
  skipped: boolean;
};

const readDimensions = async (filePath: string): Promise<{ width: number; height: number }> => {
  const meta = await sharp(filePath).metadata();
  return { width: meta.width ?? 0, height: meta.height ?? 0 };
};

/**
 * The file's bytes, scaled down on disk first when it is wider than anything the site serves. The
 * stored source then stays identical to the local file, which `images:verify` relies on.
 */
const readSource = async (source: SourceImage, extension: string): Promise<Buffer> => {
  const bytes = await readFile(source.resolvedPath);
  if (!RASTERIZABLE_EXTENSIONS.has(extension)) return bytes;

  const { width } = await sharp(bytes).metadata();
  if (!width || width <= MAXIMUM_SOURCE_WIDTH) return bytes;

  if (dryRun) {
    console.log(
      `  [dry-run] Would scale ${source.repositoryRelativePath} from ${width}px to ${MAXIMUM_SOURCE_WIDTH}px wide.`,
    );
    return bytes;
  }
  const scaled = await sharp(bytes).resize({ width: MAXIMUM_SOURCE_WIDTH }).toBuffer();
  await writeFile(source.resolvedPath, scaled);
  console.log(
    `  Scaled ${source.repositoryRelativePath} from ${width}px to ${MAXIMUM_SOURCE_WIDTH}px wide.`,
  );
  return scaled;
};

const processImage = async (
  source: SourceImage,
  existingManifest: ImageManifest,
): Promise<ProcessResult> => {
  const key = source.repositoryRelativePath;
  const extension = getExtension(source.resolvedPath);
  const bytes = await readSource(source, extension);
  const hash = computeHash(bytes);

  const videoMimeType = VIDEO_EXTENSIONS.has(extension) ? VIDEO_MIME_TYPES[extension] : undefined;
  const contentType =
    videoMimeType ??
    ATTACHMENT_MIME_TYPES[extension] ??
    IMAGE_MIME_TYPES[extension] ??
    'application/octet-stream';
  // The source is the only object uploaded: the image host renders every other size from it.
  const ensureSource = (): Promise<number> =>
    ensureObject(sourceObjectKey(key, hash), contentType, () => bytes);

  // Check if manifest entry exists with matching hash
  const existingEntry = existingManifest.images[key];
  if (existingEntry && existingEntry.hash === hash) {
    const uploaded = backfillSources ? await ensureSource() : 0;
    return { key, entry: existingEntry, uploaded, skipped: true };
  }

  const uploaded = await ensureSource();

  // --- Rasterizable (PNG, JPG, JPEG): the site offers resized AVIF copies and an LQIP ---
  if (RASTERIZABLE_EXTENSIONS.has(extension)) {
    const meta = await sharp(bytes).metadata();
    const sourceWidth = meta.width ?? PUBLISHED_WIDTH;
    const sourceHeight = meta.height ?? 0;

    const avif = TARGET_WIDTHS.filter((targetWidth) => targetWidth <= sourceWidth);

    const lqipBuffer = await sharp(bytes)
      .resize({ width: 24, withoutEnlargement: true })
      .webp({ quality: 30 })
      .blur(10)
      .toBuffer();
    const lqip = `data:image/webp;base64,${lqipBuffer.toString('base64')}`;

    // Dimensions of the widest published copy
    const width = Math.min(sourceWidth, PUBLISHED_WIDTH);
    const height = Math.round(width * (sourceHeight / sourceWidth));

    return { key, entry: { hash, width, height, avif, lqip }, uploaded, skipped: false };
  }

  // --- Everything else is served as stored ---
  let dimensions = { width: 0, height: 0 };
  if (extension === '.svg') {
    // SVGs may not have intrinsic dimensions — use 0,0 as fallback
    dimensions = await readDimensions(source.resolvedPath).catch(() => dimensions);
  } else if (extension in IMAGE_MIME_TYPES) {
    dimensions = await readDimensions(source.resolvedPath);
  }

  const isAttachment = AUDIO_EXTENSIONS.has(extension) || PDF_EXTENSIONS.has(extension);
  return {
    key,
    entry: {
      hash,
      ...(isAttachment ? { width: 0, height: 0 } : dimensions),
      avif: [],
      ...(videoMimeType ? { videoMimeType } : {}),
    },
    uploaded,
    skipped: false,
  };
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
  const existingManifest = await loadExistingManifest();
  const existingCount = Object.keys(existingManifest.images).length;
  console.log(`Existing manifest has ${existingCount} entries.`);

  console.log('Processing images...');
  const sources = [...allImages.values()];
  const results = await mapWithConcurrency(sources, CONCURRENCY, (source) =>
    processImage(source, existingManifest),
  );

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
