#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
  avifObjectKey,
  createEmptyImageManifest,
  imageObjectKeys,
  normalizeImageManifest,
  originalObjectKey,
  parseImageManifest,
  sourceObjectKey,
  type ImageManifest,
  type ImageManifestEntry,
} from '@stevekinney/utilities/image-manifest';
import { writeFormattedJson } from '@stevekinney/utilities/write-formatted-json';
import { mapWithConcurrency } from './image-sources.ts';
import {
  IMAGE_BUCKET,
  ImageStorageError,
  assertImageStorageAccess,
  deleteImageObject,
  imageObjectExists,
  putImageObject,
} from './image-storage.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST_PATH = path.resolve(REPOSITORY_ROOT, 'image-manifest.json');

const MARKDOWN_PATTERNS = ['writing/**/*.md', 'courses/**/*.md', 'projects/**/*.md'];
const TARGET_WIDTHS = [480, 1024, 1600];
const MAIN_WIDTH = 1600;
// Every upload is a wrangler process, so this stays well below the sharp-only limit it replaced.
const CONCURRENCY = 4;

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
const prune = args.includes('--prune') || args.includes('--prune-blobs');
// Unchanged images are skipped without a request, so sources uploaded before the source object
// existed need one deliberate pass that checks every entry.
const backfillSources = args.includes('--backfill-sources');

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

const processImage = async (
  source: SourceImage,
  existingManifest: ImageManifest,
): Promise<ProcessResult> => {
  const key = source.repositoryRelativePath;
  const bytes = await readFile(source.resolvedPath);
  const hash = computeHash(bytes);
  const extension = getExtension(source.resolvedPath);

  const videoMimeType = VIDEO_EXTENSIONS.has(extension) ? VIDEO_MIME_TYPES[extension] : undefined;
  const contentType =
    videoMimeType ??
    ATTACHMENT_MIME_TYPES[extension] ??
    IMAGE_MIME_TYPES[extension] ??
    'application/octet-stream';
  // The untouched file. Nothing else in the bucket holds the bytes the hash was computed from.
  const ensureSource = (): Promise<number> =>
    ensureObject(sourceObjectKey(key, hash), contentType, () => bytes);

  // Check if manifest entry exists with matching hash
  const existingEntry = existingManifest.images[key];
  if (existingEntry && existingEntry.hash === hash) {
    const uploaded = backfillSources ? await ensureSource() : 0;
    return { key, entry: existingEntry, uploaded, skipped: true };
  }

  const originalKey = originalObjectKey(key, hash);
  const sourceUploads = await ensureSource();

  // --- Rasterizable (PNG, JPG, JPEG): resized original, AVIF variants, LQIP ---
  if (RASTERIZABLE_EXTENSIONS.has(extension)) {
    const meta = await sharp(source.resolvedPath).metadata();
    const sourceWidth = meta.width ?? MAIN_WIDTH;
    const sourceHeight = meta.height ?? 0;

    let uploaded = sourceUploads;
    uploaded += await ensureObject(originalKey, IMAGE_MIME_TYPES[extension], () =>
      sharp(source.resolvedPath).resize({ width: MAIN_WIDTH, withoutEnlargement: true }).toBuffer(),
    );

    const avif = TARGET_WIDTHS.filter((targetWidth) => targetWidth <= sourceWidth);
    for (const targetWidth of avif) {
      uploaded += await ensureObject(avifObjectKey(hash, targetWidth), 'image/avif', () =>
        sharp(source.resolvedPath)
          .resize({ width: targetWidth, withoutEnlargement: true })
          .avif({ quality: 60 })
          .toBuffer(),
      );
    }

    const lqipBuffer = await sharp(source.resolvedPath)
      .resize({ width: 24, withoutEnlargement: true })
      .webp({ quality: 30 })
      .blur(10)
      .toBuffer();
    const lqip = `data:image/webp;base64,${lqipBuffer.toString('base64')}`;

    // Compute effective dimensions (after resize to MAIN_WIDTH)
    const width = Math.min(sourceWidth, MAIN_WIDTH);
    const height = Math.round(width * (sourceHeight / sourceWidth));

    return { key, entry: { hash, width, height, avif, lqip }, uploaded, skipped: false };
  }

  // --- Everything else is published as-is ---
  const uploaded = sourceUploads + (await ensureObject(originalKey, contentType, () => bytes));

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
  const { images: allImages } = await discoverAllImages(MARKDOWN_PATTERNS, REPOSITORY_ROOT);
  console.log(`Found ${allImages.size} unique image references.`);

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
  let totalUploaded = 0;
  let totalSkipped = 0;
  let totalProcessed = 0;

  for (const result of results) {
    newManifest.images[result.key] = result.entry;
    totalUploaded += result.uploaded;
    if (result.skipped) totalSkipped++;
    else totalProcessed++;
  }

  // Orphaned objects come from the manifest diff: removed keys and changed hashes. Two paths can
  // hold the same bytes, so an object another entry still references is not an orphan.
  const referencedKeys = new Set(allImages.keys());
  const liveObjectKeys = new Set(
    Object.entries(newManifest.images).flatMap(([key, entry]) => imageObjectKeys(key, entry)),
  );
  const orphanedObjectKeys = new Set<string>();
  const staleKeys: string[] = [];

  for (const [key, oldEntry] of Object.entries(existingManifest.images)) {
    if (!referencedKeys.has(key)) staleKeys.push(key);
    else if (newManifest.images[key]?.hash === oldEntry.hash) continue;

    for (const objectKey of imageObjectKeys(key, oldEntry)) {
      if (!liveObjectKeys.has(objectKey)) orphanedObjectKeys.add(objectKey);
    }
  }

  if (staleKeys.length > 0) {
    console.log(`\nPruning ${staleKeys.length} stale manifest entries:`);
    for (const key of staleKeys) {
      console.log(`  - ${key}`);
    }
  }

  if (orphanedObjectKeys.size > 0 && !prune) {
    console.log(
      `\n${orphanedObjectKeys.size} orphaned object(s) remain in ${IMAGE_BUCKET}; pass --prune to delete them.`,
    );
  }

  if (orphanedObjectKeys.size > 0 && prune) {
    if (dryRun) {
      console.log(`[dry-run] Would delete ${orphanedObjectKeys.size} orphaned object(s):`);
      for (const objectKey of orphanedObjectKeys) console.log(`  - ${objectKey}`);
    } else {
      await requireStorageAccess();
      console.log(`Deleting ${orphanedObjectKeys.size} orphaned object(s)...`);
      for (const objectKey of orphanedObjectKeys) {
        try {
          await deleteImageObject(objectKey);
          console.log(`  Deleted: ${objectKey}`);
        } catch (error) {
          console.warn(`  ${(error as Error).message}`);
        }
      }
    }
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
  console.log(`  Skipped:   ${totalSkipped} (unchanged)`);
  console.log(`  Pruned:    ${staleKeys.length} stale entries`);
  if (dryRun) console.log('  (dry run — no changes made)');
};

try {
  await main();
} catch (error) {
  if (!(error instanceof ImageStorageError)) throw error;
  console.error(error.message);
  process.exit(1);
}
