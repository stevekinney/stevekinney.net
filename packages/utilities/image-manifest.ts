/**
 * The image manifest and the URLs it implies. The manifest stores no URLs: every published object
 * lives at a key derived from the source file's hash, so the host below is the only place the
 * image origin is written down. This module is imported by browser code; keep it free of `node:`
 * imports.
 */

/** Origin of the public image bucket. The only place this host appears in the repository. */
export const IMAGE_HOST = 'https://pub-02c77c0612a842359a8ce92546b295a2.r2.dev';

export const IMAGE_MANIFEST_VERSION = 2;

export type ImageManifestEntry = {
  /** Truncated SHA-256 of source image bytes (first 16 hex chars) */
  hash: string;
  /** Published pixel dimensions; 0 when unknown (video, audio, PDF, some SVGs) */
  width: number;
  height: number;
  /** Widths of the published AVIF variants; empty for SVG/GIF/video */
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

/** Bucket key of the published original, which keeps the source file's extension. */
export const originalObjectKey = (sourcePath: string, hash: string): string =>
  `images/${hash}/original${extensionOf(sourcePath)}`;

/**
 * Bucket key of the untouched source file. The published original of a PNG or JPEG is a resized
 * re-encode, so this is the only object that holds the bytes the hash was computed from. The
 * source files are not in git; `bun images:pull` restores them from these objects.
 */
export const sourceObjectKey = (sourcePath: string, hash: string): string =>
  `images/${hash}/source${extensionOf(sourcePath)}`;

/** Bucket key of one AVIF variant. */
export const avifObjectKey = (hash: string, width: number): string =>
  `images/${hash}/avif-${width}w.avif`;

/**
 * Every published bucket key an entry owns: its original, then its AVIF variants. The source
 * object is left out on purpose: these keys are what `--prune` deletes, and the source is the
 * only copy of the file.
 */
export const imageObjectKeys = (
  sourcePath: string,
  entry: Pick<ImageManifestEntry, 'hash' | 'avif'>,
): string[] => [
  originalObjectKey(sourcePath, entry.hash),
  ...entry.avif.map((width) => avifObjectKey(entry.hash, width)),
];

/** Public URL of a bucket key. */
export const imageObjectUrl = (objectKey: string): string => `${IMAGE_HOST}/${objectKey}`;

/** Public URL of an entry's original. `sourcePath` is the entry's manifest key. */
export const originalImageUrl = (
  sourcePath: string,
  entry: Pick<ImageManifestEntry, 'hash'>,
): string => imageObjectUrl(originalObjectKey(sourcePath, entry.hash));

/** Public URL of an entry's untouched source file. `sourcePath` is the entry's manifest key. */
export const sourceImageUrl = (
  sourcePath: string,
  entry: Pick<ImageManifestEntry, 'hash'>,
): string => imageObjectUrl(sourceObjectKey(sourcePath, entry.hash));

/** Public URL of one of an entry's AVIF variants. */
export const avifImageUrl = (entry: Pick<ImageManifestEntry, 'hash'>, width: number): string =>
  imageObjectUrl(avifObjectKey(entry.hash, width));

/** The `srcset` value covering every AVIF variant of an entry. */
export const avifSourceSet = (entry: Pick<ImageManifestEntry, 'hash' | 'avif'>): string =>
  entry.avif.map((width) => `${avifImageUrl(entry, width)} ${width}w`).join(', ');

// ---------------------------------------------------------------------------
// Parsing and serialization
// ---------------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isImageManifestEntry = (value: unknown): value is ImageManifestEntry =>
  isRecord(value) &&
  typeof value.hash === 'string' &&
  typeof value.width === 'number' &&
  typeof value.height === 'number' &&
  Array.isArray(value.avif) &&
  value.avif.every((width) => typeof width === 'number') &&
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
