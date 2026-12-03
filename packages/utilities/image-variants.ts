/**
 * Resized copies of an image, made on request by the image host. A variant is named by a query
 * string on the image's own URL; the host renders it once and stores it in the bucket. This module
 * is shared by the host, which reads the query, and the website, which writes it. Keep it free of
 * `node:` imports.
 *
 * The URLs are public, and every new variant costs an image transformation and a stored object.
 * So the host renders only the variants listed here, which are the ones the website links to, and
 * accepts only the one spelling of each that `variantQuery` writes.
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

/** Every variant is encoded at this quality; it is part of the stored key. */
export const VARIANT_QUALITY = 85;
/** The format of a variant whose URL names none. */
export const DEFAULT_VARIANT_FORMAT: VariantFormat = 'webp';

export type ImageVariant = { width: VariantWidth; format: VariantFormat };
export type VariantOptions = { width: number; format?: VariantFormat };

export const isVariantWidth = (width: number): width is VariantWidth =>
  (VARIANT_WIDTHS as readonly number[]).includes(width);

/**
 * The query string, with its `?`, that asks the host for a variant. It is the only spelling the
 * host accepts, so every variant has one URL and one cache entry. Throws for a width the host
 * does not render: a URL built from one would be refused.
 */
export const variantQuery = ({
  width,
  format = DEFAULT_VARIANT_FORMAT,
}: VariantOptions): string => {
  if (!isVariantWidth(width)) {
    throw new Error(
      `The image host does not render ${width}px; add it to VARIANT_WIDTHS or use one of ${VARIANT_WIDTHS.join(', ')}.`,
    );
  }
  return format === DEFAULT_VARIANT_FORMAT ? `?w=${width}` : `?w=${width}&format=${format}`;
};

const VARIANTS_BY_QUERY: ReadonlyMap<string, ImageVariant> = new Map(
  VARIANT_WIDTHS.flatMap((width) =>
    (Object.keys(VARIANT_FORMATS) as VariantFormat[]).map((format): [string, ImageVariant] => [
      variantQuery({ width, format }),
      { width, format },
    ]),
  ),
);

/**
 * What a URL's query string (`url.search`) asks for: `null` for the image as stored, a variant for
 * one of the listed queries, and `undefined` for anything else, which the host refuses.
 */
export const parseImageVariant = (search: string): ImageVariant | null | undefined =>
  search === '' ? null : VARIANTS_BY_QUERY.get(search);

/** Bucket key of a stored variant. */
export const variantObjectKey = (objectKey: string, variant: ImageVariant): string =>
  `variants/${objectKey}/w${variant.width}-q${VARIANT_QUALITY}.${variant.format}`;
