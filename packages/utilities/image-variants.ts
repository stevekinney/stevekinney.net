/**
 * Resized copies of an image. A variant is its own object in the bucket, and its URL path is that
 * object's key, so a stored variant can be served straight from the bucket with no code running.
 * The image host Worker renders a variant the first time it is asked for and stores it; the sync
 * asks for every variant before a page links to it. This module is shared by the host, which reads
 * the key, and the website, which writes it. Keep it free of `node:` imports.
 *
 * The URLs are public, and every new variant costs an image transformation and a stored object.
 * So only the variants listed here exist, which are the ones the website links to.
 */

/** Every width the website asks for: the `srcset` widths, the published width, and the portrait. */
export const VARIANT_WIDTHS = [480, 800, 960, 1600] as const;
export type VariantWidth = (typeof VARIANT_WIDTHS)[number];

export const VARIANT_FORMATS = {
  webp: 'image/webp',
  avif: 'image/avif',
} as const;
export type VariantFormat = keyof typeof VARIANT_FORMATS;

/** Content types the host can resize. Anything else is served as stored. */
export const TRANSFORMABLE_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
]);

/**
 * What every stored image object and every immutable response says about caching. Keys are
 * content-addressed, so the bytes behind one never change. Shared by the host, the upload script
 * and the website's header policy so they cannot disagree.
 */
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** Every variant is encoded at this quality; it is part of the stored key. */
export const VARIANT_QUALITY = 85;
/** The format of a variant whose URL names none. */
const DEFAULT_VARIANT_FORMAT: VariantFormat = 'webp';

export type ImageVariant = { width: VariantWidth; format: VariantFormat };
export type VariantOptions = { width: number; format?: VariantFormat };

const isVariantWidth = (width: number): width is VariantWidth =>
  (VARIANT_WIDTHS as readonly number[]).includes(width);

const isVariantFormat = (format: string): format is VariantFormat =>
  Object.hasOwn(VARIANT_FORMATS, format);

/**
 * Bucket key, and URL path, of a variant of the object at `objectKey`. Throws for a width that is
 * not listed: no such variant can exist, so a URL built from one would be a 404.
 */
export const variantObjectKey = (
  objectKey: string,
  { width, format = DEFAULT_VARIANT_FORMAT }: VariantOptions,
): string => {
  if (!isVariantWidth(width)) {
    throw new Error(
      `There is no ${width}px image variant; add it to VARIANT_WIDTHS or use one of ${VARIANT_WIDTHS.join(', ')}.`,
    );
  }
  return `variants/${objectKey}/w${width}-q${VARIANT_QUALITY}.${format}`;
};

const VARIANT_KEY = /^variants\/(.+)\/w(\d+)-q\d+\.([a-z]+)$/;

/**
 * The source key and variant a bucket key names, or null when it is not the key of a listed
 * variant. Only the exact key `variantObjectKey` writes is accepted, so each variant has one URL.
 */
export const parseVariantKey = (
  key: string,
): { sourceKey: string; variant: ImageVariant } | null => {
  const match = VARIANT_KEY.exec(key);
  if (!match) return null;
  const [, sourceKey, width, format] = match;
  const numericWidth = Number(width);
  if (!isVariantWidth(numericWidth) || !isVariantFormat(format)) return null;
  const variant = { width: numericWidth, format };
  return variantObjectKey(sourceKey, variant) === key ? { sourceKey, variant } : null;
};
