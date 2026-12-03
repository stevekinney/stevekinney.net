/**
 * The image host: a Worker in front of the image bucket. It serves each object at its key, and
 * resizes an image when the URL carries variant parameters (`?w=1280&format=avif`). A variant is
 * rendered once with the Images binding and written back to the bucket, so later requests for the
 * same size are a plain read.
 *
 * Object keys are content-addressed, so every response is immutable.
 */
import {
  TRANSFORMABLE_CONTENT_TYPES,
  VARIANT_FORMATS,
  parseImageVariant,
  variantObjectKey,
  type ImageVariant,
} from '@stevekinney/utilities/image-variants';

/** The parts of the R2 and Images bindings this Worker uses. */
export type StoredObject = {
  size: number;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
  range?: { offset?: number; length?: number; suffix?: number };
  /** Absent when a conditional read matched and the caller's copy is current. */
  body?: ReadableStream;
  writeHttpMetadata: (headers: Headers) => void;
};

export type ImageBucket = {
  get: (
    key: string,
    options?: { onlyIf?: Headers; range?: Headers },
  ) => Promise<StoredObject | null>;
  put: (
    key: string,
    value: ArrayBuffer,
    options: { httpMetadata: { contentType: string; cacheControl: string } },
  ) => Promise<unknown>;
};

export type ImageTransformer = {
  input: (stream: ReadableStream) => {
    transform: (options: { width?: number; height?: number; fit: string }) => {
      output: (options: {
        format: string;
        quality: number;
      }) => Promise<{ response: () => Response; contentType: () => string }>;
    };
  };
};

export type Environment = { BUCKET: ImageBucket; IMAGES: ImageTransformer };
export type ExecutionContext = { waitUntil: (promise: Promise<unknown>) => void };

const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Only published images are served; stored variants are reached through their parameters. */
const SERVED_PREFIX = 'images/';

const notFound = (): Response => new Response('Not found', { status: 404 });

const respond = (object: StoredObject, request: Request): Response => {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', IMMUTABLE);
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Access-Control-Allow-Origin', '*');

  if (!object.body) return new Response(null, { status: 304, headers });
  const body = request.method === 'HEAD' ? null : object.body;

  const { range } = object;
  if (range && request.headers.has('Range')) {
    const start =
      range.suffix !== undefined ? Math.max(0, object.size - range.suffix) : (range.offset ?? 0);
    const length = Math.min(
      range.suffix ?? range.length ?? object.size - start,
      object.size - start,
    );
    headers.set('Content-Range', `bytes ${start}-${start + length - 1}/${object.size}`);
    headers.set('Content-Length', String(length));
    return new Response(body, { status: 206, headers });
  }

  headers.set('Content-Length', String(object.size));
  return new Response(body, { headers });
};

const serveVariant = async (
  key: string,
  variant: ImageVariant,
  request: Request,
  environment: Environment,
  context: ExecutionContext,
): Promise<Response> => {
  const variantKey = variantObjectKey(key, variant);
  const stored = await environment.BUCKET.get(variantKey, { onlyIf: request.headers });
  if (stored) return respond(stored, request);

  const original = await environment.BUCKET.get(key);
  if (!original?.body) return notFound();
  // Videos, PDFs and SVGs ignore the parameters and are served as stored.
  if (!TRANSFORMABLE_CONTENT_TYPES.has(original.httpMetadata?.contentType ?? '')) {
    return respond(original, request);
  }

  const result = await environment.IMAGES.input(original.body)
    // `scale-down` never enlarges, so asking for more than the source has returns the source size.
    .transform({ width: variant.width, height: variant.height, fit: variant.fit ?? 'scale-down' })
    .output({ format: VARIANT_FORMATS[variant.format], quality: variant.quality });
  const bytes = await result.response().arrayBuffer();
  const contentType = result.contentType();

  context.waitUntil(
    environment.BUCKET.put(variantKey, bytes, {
      httpMetadata: { contentType, cacheControl: IMMUTABLE },
    }),
  );

  return new Response(request.method === 'HEAD' ? null : bytes, {
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': IMMUTABLE,
      'Access-Control-Allow-Origin': '*',
    },
  });
};

const objectKeyOf = (url: URL): string | null => {
  try {
    const key = decodeURIComponent(url.pathname.slice(1));
    return key.startsWith(SERVED_PREFIX) ? key : null;
  } catch {
    return null;
  }
};

export const handleRequest = async (
  request: Request,
  environment: Environment,
  context: ExecutionContext,
): Promise<Response> => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const url = new URL(request.url);
  const key = objectKeyOf(url);
  if (!key) return notFound();

  const variant = parseImageVariant(url.searchParams);
  if (variant) return serveVariant(key, variant, request, environment, context);

  const object = await environment.BUCKET.get(key, {
    onlyIf: request.headers,
    range: request.headers,
  });
  return object ? respond(object, request) : notFound();
};

export default { fetch: handleRequest };
