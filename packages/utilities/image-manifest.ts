/**
 * The image manifest and the URLs it implies. The manifest stores no URLs: the bucket holds one
 * object per source file, at a key derived from the file's hash, and the image host renders every
 * smaller size from it on request. The host below is the only place the image origin is written
 * down. This module is imported by browser code; keep it free of `node:` imports.
 */
import { VARIANT_WIDTHS, variantObjectKey, type VariantOptions } from './image-variants.ts';

/**
 * The origin every published image URL points at: the image bucket's own public domain. Every URL
 * path is a bucket key, so the bucket serves it with no Worker running. It cannot render, and
 * Cloudflare caches its 404s for hours, so nothing may ask it for an object that is not stored yet;
 * the sync renders every variant before a page links to it.
 */
export const IMAGE_HOST = 'https://images.stevekinney.com';

/**
 * The image host Worker, which serves the same paths, renders a variant the first time it is asked
 * for, and never lets a 404 be cached. The sync, verify and pull scripts read and check the bucket
 * through it; pages use `IMAGE_HOST`.
 */
export const IMAGE_RENDER_HOST = 'https://website-images.lostgradient.workers.dev';

/** The widest copy of an image the site links to. Wider sources are scaled down to it. */
export const PUBLISHED_WIDTH = 1600;

export const IMAGE_MANIFEST_VERSION = 2;

export type ImageManifestEntry = {
  /** Truncated SHA-256 of source image bytes (first 16 hex chars) */
  hash: string;
  /**
   * Pixel dimensions of the widest published copy (the source scaled to `PUBLISHED_WIDTH` when it
   * is wider); 0 when unknown (video, audio, PDF, some SVGs)
   */
  width: number;
  height: number;
  /** Widths the site offers as AVIF; empty for files served as stored (SVG/GIF/video/PDF) */
  avif: number[];
  /** Base64 data URI for LQIP; absent for SVG/GIF/video */
  lqip?: string;
  /** MIME type, e.g. "video/mp4"; present only for videos */
  videoMimeType?: string;
};

export type ImageManifest = {
  version: typeof IMAGE_MANIFEST_VERSION;
  /** Keyed by the source file's repository-relative path, which also supplies its extension. */
  images: Record<string, ImageManifestEntry>;
};

export const createEmptyImageManifest = (): ImageManifest => ({
  version: IMAGE_MANIFEST_VERSION,
  images: {},
});

// ---------------------------------------------------------------------------
// Object keys and URLs
// ---------------------------------------------------------------------------

/** The lowercased extension of a path, with its dot; matches `path.extname` for file names. */
const extensionOf = (sourcePath: string): string => {
  const name = sourcePath.slice(sourcePath.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot).toLowerCase();
};

/**
 * Bucket key of a source file: the untouched bytes the hash was computed from. It is the only
 * object the sync uploads; the image host renders and stores every other size. The source files
 * are not in git, and `bun images:pull` restores them from these objects.
 */
export const sourceObjectKey = (sourcePath: string, hash: string): string =>
  `images/${hash}/source${extensionOf(sourcePath)}`;

/** Public URL of a bucket key. */
const imageObjectUrl = (objectKey: string): string => `${IMAGE_HOST}/${objectKey}`;

type Addressed = Pick<ImageManifestEntry, 'hash'>;
type Sized = Pick<ImageManifestEntry, 'hash' | 'avif'>;

/** Public URL of an entry's source file as stored. `sourcePath` is the entry's manifest key. */
export const sourceImageUrl = (sourcePath: string, entry: Addressed): string =>
  imageObjectUrl(sourceObjectKey(sourcePath, entry.hash));

/**
 * Public URL of a resized copy of an entry. Throws for a width outside `VARIANT_WIDTHS`, the only
 * sizes that exist.
 */
export const resizedImageUrl = (
  sourcePath: string,
  entry: Addressed,
  options: VariantOptions,
): string => imageObjectUrl(variantObjectKey(sourceObjectKey(sourcePath, entry.hash), options));

/**
 * The URL to link or embed an entry by when the reader's screen is unknown: the published-width
 * copy of an image the site resizes, and the stored file for everything else.
 */
export const publishedImageUrl = (sourcePath: string, entry: Sized): string =>
  entry.avif.length > 0
    ? resizedImageUrl(sourcePath, entry, { width: PUBLISHED_WIDTH })
    : sourceImageUrl(sourcePath, entry);

/** The `srcset` value covering every AVIF width of an entry. */
export const avifSourceSet = (sourcePath: string, entry: Sized): string =>
  entry.avif
    .map((width) => `${resizedImageUrl(sourcePath, entry, { width, format: 'avif' })} ${width}w`)
    .join(', ');

/**
 * Bucket keys of every variant the helpers above link to for an entry: its `fallbackWidth` copy and
 * each AVIF width. The sync renders these before a page can link to them.
 */
export const linkedVariantKeys = (
  sourcePath: string,
  entry: Sized,
  fallbackWidth: number = PUBLISHED_WIDTH,
): string[] => {
  if (entry.avif.length === 0) return [];
  const sourceKey = sourceObjectKey(sourcePath, entry.hash);
  return [
    variantObjectKey(sourceKey, { width: fallbackWidth }),
    ...entry.avif.map((width) => variantObjectKey(sourceKey, { width, format: 'avif' })),
  ];
};

/**
 * The home page portrait. It is the one resized image that is not in the manifest: its file lives
 * in the website's own assets and its source is in the bucket under this hash.
 */
export const SELF_PORTRAIT = {
  sourcePath: 'self-portrait.jpg',
  hash: '889e826f59de6854',
  avif: [480, 800],
  fallbackWidth: 800,
};

// ---------------------------------------------------------------------------
// Parsing and serialization
// ---------------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The first 16 hex characters of a SHA-256 digest. */
const MANIFEST_HASH = /^[0-9a-f]{16}$/;

const isDimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

// A width outside VARIANT_WIDTHS has no stored variant, and building its URL throws, so it is
// refused here rather than during a page render.
const isVariantWidthList = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.every((width) => (VARIANT_WIDTHS as readonly unknown[]).includes(width));

const isImageManifestEntry = (value: unknown): value is ImageManifestEntry =>
  isRecord(value) &&
  typeof value.hash === 'string' &&
  MANIFEST_HASH.test(value.hash) &&
  isDimension(value.width) &&
  isDimension(value.height) &&
  isVariantWidthList(value.avif) &&
  (value.lqip === undefined || typeof value.lqip === 'string') &&
  (value.videoMimeType === undefined || typeof value.videoMimeType === 'string');

/** Returns the manifest when `value` is one in the current format, otherwise null. */
export const parseImageManifest = (value: unknown): ImageManifest | null => {
  if (!isRecord(value) || value.version !== IMAGE_MANIFEST_VERSION || !isRecord(value.images)) {
    return null;
  }
  if (!Object.values(value.images).every(isImageManifestEntry)) return null;
  return value as unknown as ImageManifest;
};

/**
 * The manifest as it is written to disk: images sorted by path and every entry's properties in one
 * fixed order, so a change to one image is a change to that image's lines only.
 */
export const normalizeImageManifest = (manifest: ImageManifest): ImageManifest => ({
  version: IMAGE_MANIFEST_VERSION,
  images: Object.fromEntries(
    Object.entries(manifest.images)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([sourcePath, entry]): [string, ImageManifestEntry] => [
        sourcePath,
        {
          hash: entry.hash,
          width: entry.width,
          height: entry.height,
          avif: [...entry.avif],
          ...(entry.lqip ? { lqip: entry.lqip } : {}),
          ...(entry.videoMimeType ? { videoMimeType: entry.videoMimeType } : {}),
        },
      ]),
  ),
});
