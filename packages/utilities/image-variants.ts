/**
 * Resized copies of an image, made on request by the image host. A variant is named by query
 * parameters on the image's own URL; the host renders it once and stores it in the bucket. This
 * module is shared by the host, which parses the parameters, and the website, which writes them.
 * Keep it free of `node:` imports.
 */

/**
 * Requested widths and heights snap up to this ladder. The URLs are public, so the ladder caps
 * how many copies of one image anyone can make, and it is why nothing wider than the last entry
 * is ever rendered.
 */
export const VARIANT_SIZES = [
  64, 128, 256, 320, 480, 640, 800, 960, 1280, 1600, 1920, 2560, 3200, 3840,
] as const;

export const VARIANT_FITS = ['scale-down', 'contain', 'cover', 'crop', 'pad'] as const;
export type VariantFit = (typeof VARIANT_FITS)[number];

export const VARIANT_FORMATS = {
  webp: 'image/webp',
  avif: 'image/avif',
  jpeg: 'image/jpeg',
  png: 'image/png',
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

export const DEFAULT_VARIANT_QUALITY = 85;
export const DEFAULT_VARIANT_FORMAT: VariantFormat = 'webp';

export type ImageVariant = {
  width?: number;
  height?: number;
  fit?: VariantFit;
  quality: number;
  format: VariantFormat;
};

/** The smallest ladder size that is at least `value`, or the largest one when none is. */
export const snapToVariantSize = (
  value: string | number | null | undefined,
): number | undefined => {
  const requested = typeof value === 'number' ? value : Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(requested) || requested <= 0) return undefined;
  return VARIANT_SIZES.find((size) => size >= requested) ?? VARIANT_SIZES.at(-1);
};

const isFit = (value: string | null): value is VariantFit =>
  value !== null && (VARIANT_FITS as readonly string[]).includes(value);

const isFormat = (value: string | null): value is VariantFormat =>
  value !== null && Object.hasOwn(VARIANT_FORMATS, value);

/**
 * The variant a URL's query asks for, or null when it asks for the image as stored. Sizes snap to
 * the ladder, quality rounds to a multiple of five, and unknown values fall back to defaults, so
 * near-identical requests share one stored copy.
 */
export const parseImageVariant = (parameters: URLSearchParams): ImageVariant | null => {
  const width = snapToVariantSize(parameters.get('w') ?? parameters.get('width'));
  const height = snapToVariantSize(parameters.get('h') ?? parameters.get('height'));
  const requestedFormat = parameters.get('format') ?? parameters.get('f');
  if (!width && !height && !requestedFormat) return null;

  const fit = parameters.get('fit');
  const requestedQuality = Number(parameters.get('q') ?? parameters.get('quality'));
  const quality = Math.round(requestedQuality / 5) * 5 || DEFAULT_VARIANT_QUALITY;

  return {
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(isFit(fit) ? { fit } : {}),
    quality: Math.min(100, Math.max(10, quality)),
    format: isFormat(requestedFormat) ? requestedFormat : DEFAULT_VARIANT_FORMAT,
  };
};

/** Bucket key of a stored variant. The parts are in a fixed order with defaults filled in. */
export const variantObjectKey = (objectKey: string, variant: ImageVariant): string => {
  const parts = [
    variant.width && `w${variant.width}`,
    variant.height && `h${variant.height}`,
    variant.fit,
    `q${variant.quality}`,
  ].filter(Boolean);
  return `variants/${objectKey}/${parts.join('-')}.${variant.format}`;
};

export type VariantOptions = {
  width?: number;
  height?: number;
  fit?: VariantFit;
  quality?: number;
  format?: VariantFormat;
};

/** The query string, with its `?`, that asks the host for a variant; empty when no option is set. */
export const variantQuery = (options: VariantOptions): string => {
  const parameters = new URLSearchParams();
  if (options.width) parameters.set('w', String(options.width));
  if (options.height) parameters.set('h', String(options.height));
  if (options.fit) parameters.set('fit', options.fit);
  if (options.quality) parameters.set('q', String(options.quality));
  if (options.format) parameters.set('format', options.format);
  const query = parameters.toString();
  return query ? `?${query}` : '';
};
