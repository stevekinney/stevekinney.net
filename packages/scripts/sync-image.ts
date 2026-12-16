import { readFile } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import {
  AUDIO_EXTENSIONS,
  PDF_EXTENSIONS,
  VIDEO_EXTENSIONS,
  type SourceImage,
} from '@stevekinney/utilities/image-discovery';
import {
  PUBLISHED_WIDTH,
  sourceObjectKey,
  type ImageManifest,
  type ImageManifestEntry,
} from '@stevekinney/utilities/image-manifest';
import type { VariantWidth } from '@stevekinney/utilities/image-variants';

import { manifestHashOf } from './image-sources.ts';

/**
 * What `images:sync` does for one image: hash the file, upload its source when the bucket lacks
 * it, and describe it for the manifest. Kept apart from the command so it can be tested; it
 * touches the bucket only through the `ensureObject` it is given, and never writes to the file.
 */

// Widths the site offers as AVIF. Each must be in VARIANT_WIDTHS (image-variants.ts): the image
// host refuses any other width, and `avifSourceSet` throws for one.
export const TARGET_WIDTHS: readonly VariantWidth[] = [480, 960, PUBLISHED_WIDTH];

const RASTERIZABLE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);

// Nothing wider is ever served. The sync stores the file exactly as it is on disk, so a wider
// source is refused rather than scaled down in place or uploaded at full size.
export const MAXIMUM_SOURCE_WIDTH = 5120;

/** A raster source wider than `MAXIMUM_SOURCE_WIDTH`: it is not uploaded and the sync fails. */
export class SourceTooWideError extends Error {
  constructor(
    readonly repositoryRelativePath: string,
    readonly width: number,
  ) {
    super(
      `${repositoryRelativePath} is ${width}px wide, over the ${MAXIMUM_SOURCE_WIDTH}px limit. ` +
        `Resize it to ${MAXIMUM_SOURCE_WIDTH}px wide or less (for example \`sips --resampleWidth ${MAXIMUM_SOURCE_WIDTH} ${repositoryRelativePath}\`), then run the sync again. Nothing was uploaded for this file.`,
    );
  }
}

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

/**
 * Uploads an object unless the bucket already holds it, and returns how many uploads that took
 * (or would take, in a dry run).
 */
export type EnsureObject = (
  objectKey: string,
  contentType: string,
  body: () => Buffer | Promise<Buffer>,
) => Promise<number>;

export type SyncImageOptions = {
  /** Check the bucket for the source of an unchanged entry too. */
  backfillSources: boolean;
  /** Describe every image on disk again, even when its hash is unchanged. */
  rebuild: boolean;
};

export type ProcessResult = {
  key: string;
  entry: ImageManifestEntry;
  uploaded: number;
  skipped: boolean;
};

const readDimensions = async (filePath: string): Promise<{ width: number; height: number }> => {
  const meta = await sharp(filePath).metadata();
  return { width: meta.width ?? 0, height: meta.height ?? 0 };
};

export const processImage = async (
  source: SourceImage,
  existingManifest: ImageManifest,
  options: SyncImageOptions,
  ensureObject: EnsureObject,
): Promise<ProcessResult> => {
  const key = source.repositoryRelativePath;
  const extension = path.extname(source.resolvedPath).toLowerCase();
  // The bytes are stored and hashed exactly as they are on disk, so the stored object, the local
  // file and the manifest hash always agree, which `images:check`, `images:verify` and
  // `images:pull` rely on. Nothing here ever writes to the author's file.
  const bytes = await readFile(source.resolvedPath);
  const hash = manifestHashOf(bytes);

  if (RASTERIZABLE_EXTENSIONS.has(extension)) {
    const { width } = await sharp(bytes).metadata();
    if (width !== undefined && width > MAXIMUM_SOURCE_WIDTH) {
      throw new SourceTooWideError(key, width);
    }
  }

  const videoMimeType = VIDEO_EXTENSIONS.has(extension) ? VIDEO_MIME_TYPES[extension] : undefined;
  const contentType =
    videoMimeType ??
    ATTACHMENT_MIME_TYPES[extension] ??
    IMAGE_MIME_TYPES[extension] ??
    'application/octet-stream';
  // The source is the only object uploaded: the image host renders every other size from it.
  const ensureSource = (): Promise<number> =>
    ensureObject(sourceObjectKey(key, hash), contentType, () => bytes);

  const existingEntry = existingManifest.images[key];
  if (existingEntry && existingEntry.hash === hash && !options.rebuild) {
    const uploaded = options.backfillSources ? await ensureSource() : 0;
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

    return { key, entry: { hash, width, height, avif: [...avif], lqip }, uploaded, skipped: false };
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
