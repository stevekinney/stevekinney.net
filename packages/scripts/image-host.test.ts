import { describe, expect, test } from 'bun:test';

import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  IMAGE_HOST,
  IMAGE_RENDER_HOST,
  SELF_PORTRAIT,
  linkedVariantKeys,
  parseImageManifest,
  publishedImageUrl,
  avifSourceSet,
  resizedImageUrl,
} from '@stevekinney/utilities/image-manifest';
import {
  VARIANT_WIDTHS,
  parseVariantKey,
  variantObjectKey,
} from '@stevekinney/utilities/image-variants';

import { ensureImageVariant } from './image-storage.ts';
import {
  handleRequest,
  type Environment,
  type StoredObject,
} from '../../applications/image-host/src/index.ts';

const SOURCE_KEY = 'images/0123456789abcdef/source.png';
const HOST = 'https://images.example.com';

type Stored = { bytes: Uint8Array; contentType: string };

const streamOf = (bytes: Uint8Array): ReadableStream =>
  new Response(new Uint8Array(bytes)).body as ReadableStream;

/** The range R2 reports for a `Range` header: what was asked for, as an offset and length or a suffix. */
const parseRange = (header: string | null): StoredObject['range'] => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match) return undefined;
  const [, first, last] = match;
  if (first === '') return { suffix: Number(last) };
  return last === ''
    ? { offset: Number(first) }
    : { offset: Number(first), length: Number(last) - Number(first) + 1 };
};

const createEnvironment = (objects: Record<string, Stored>) => {
  const reads: string[] = [];
  const writes: { key: string; contentType: string; cacheControl: string }[] = [];
  const transforms: { width: number; fit: string; format: string }[] = [];
  type Outcome = { response: () => Response; contentType: () => string };
  /** Set to make the next transforms fail the way the function describes. */
  const failure: { current: (() => Outcome) | null } = { current: null };

  const environment: Environment = {
    BUCKET: {
      get: async (key, options) => {
        reads.push(key);
        const stored = objects[key];
        if (!stored) return null;
        const etag = `"${key}"`;
        const current = options?.onlyIf?.get('If-None-Match') === etag;
        const range = parseRange(options?.range?.get('Range') ?? null);
        const object: StoredObject = {
          size: stored.bytes.byteLength,
          ...(range ? { range } : {}),
          httpEtag: etag,
          httpMetadata: { contentType: stored.contentType },
          writeHttpMetadata: (headers) => headers.set('Content-Type', stored.contentType),
          ...(current ? {} : { body: streamOf(stored.bytes) }),
        };
        return object;
      },
      put: async (key, value, options) => {
        objects[key] = {
          bytes: new Uint8Array(value),
          contentType: options.httpMetadata.contentType,
        };
        writes.push({ key, ...options.httpMetadata });
      },
    },
    IMAGES: {
      input: (stream) => ({
        transform: (transform) => ({
          output: async ({ format }) => {
            transforms.push({ ...transform, format });
            // A real transform reads its input, so the stream cannot be served afterwards.
            await new Response(stream).arrayBuffer();
            return failure.current
              ? failure.current()
              : {
                  response: () => new Response(`resized to ${transform.width}`),
                  contentType: () => format,
                };
          },
        }),
      }),
    },
  };

  const request = (path: string, init?: RequestInit): Promise<Response> =>
    handleRequest(new Request(`${HOST}/${path}`, init), environment);

  return { request, reads, writes, transforms, failure, environment };
};

const png = (): Record<string, Stored> => ({
  [SOURCE_KEY]: { bytes: new TextEncoder().encode('source bytes'), contentType: 'image/png' },
});

const AVIF_KEY = `variants/${SOURCE_KEY}/w960-q85.avif`;
const IMMUTABLE = 'public, max-age=31536000, immutable';

describe('image variants', () => {
  test('are named by one key each, which is also the URL path', () => {
    expect(variantObjectKey(SOURCE_KEY, { width: 960, format: 'avif' })).toBe(AVIF_KEY);
    expect(variantObjectKey(SOURCE_KEY, { width: 1600 })).toBe(
      `variants/${SOURCE_KEY}/w1600-q85.webp`,
    );
    expect(() => variantObjectKey(SOURCE_KEY, { width: 640 })).toThrow('no 640px image variant');

    for (const width of VARIANT_WIDTHS) {
      for (const format of ['webp', 'avif'] as const) {
        expect(parseVariantKey(variantObjectKey(SOURCE_KEY, { width, format }))).toEqual({
          sourceKey: SOURCE_KEY,
          variant: { width, format },
        });
      }
    }
  });

  test('do not exist under any other key', () => {
    for (const key of [
      `variants/${SOURCE_KEY}/w640-q85.avif`,
      `variants/${SOURCE_KEY}/w961-q85.avif`,
      `variants/${SOURCE_KEY}/w960-q85.png`,
      `variants/${SOURCE_KEY}/w960-q85.jpeg`,
      `variants/${SOURCE_KEY}/w960-q35.avif`,
      `variants/${SOURCE_KEY}/w0960-q85.avif`,
      `variants/${SOURCE_KEY}/w960-h128-cover-q85.avif`,
      `variants/${SOURCE_KEY}/w800-h128-cover-q35.png`,
      `variants/${SOURCE_KEY}/w960-q85.avif/`,
      `variants/${SOURCE_KEY}/`,
      `variants/w960-q85.avif`,
      SOURCE_KEY,
    ]) {
      expect(parseVariantKey(key)).toBeNull();
    }
  });

  test('cover every URL the website builds from the manifest', () => {
    const manifestPath = path.resolve(import.meta.dir, '..', '..', 'image-manifest.json');
    const manifest = parseImageManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
    expect(manifest).not.toBeNull();

    const linked = [
      resizedImageUrl(SELF_PORTRAIT.sourcePath, SELF_PORTRAIT, {
        width: SELF_PORTRAIT.fallbackWidth,
      }),
      ...avifSourceSet(SELF_PORTRAIT.sourcePath, SELF_PORTRAIT).split(', '),
    ];
    const rendered = linkedVariantKeys(
      SELF_PORTRAIT.sourcePath,
      SELF_PORTRAIT,
      SELF_PORTRAIT.fallbackWidth,
    );
    for (const [sourcePath, entry] of Object.entries(manifest!.images)) {
      if (entry.avif.length === 0) continue;
      linked.push(publishedImageUrl(sourcePath, entry));
      linked.push(...avifSourceSet(sourcePath, entry).split(', '));
      rendered.push(...linkedVariantKeys(sourcePath, entry));
    }
    expect(linked.length).toBeGreaterThan(1000);

    // Every URL a page links to names a variant the host renders, and the sync renders exactly
    // the keys those URLs point at.
    const linkedKeys = linked.map((url) => url.split(' ')[0].slice(IMAGE_HOST.length + 1));
    expect(linkedKeys.filter((key) => parseVariantKey(key) === null)).toEqual([]);
    expect(linkedKeys.sort()).toEqual(rendered.sort());
  });
});

describe('image host', () => {
  test('serves a stored object as immutable, and answers a current copy with 304', async () => {
    const { request } = createEnvironment(png());
    const response = await request(SOURCE_KEY);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('source bytes');
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const etag = response.headers.get('ETag') as string;
    const revalidated = await request(SOURCE_KEY, { headers: { 'If-None-Match': etag } });
    expect(revalidated.status).toBe(304);

    const head = await request(SOURCE_KEY, { method: 'HEAD' });
    expect(head.headers.get('Content-Length')).toBe('12');
    expect(await head.text()).toBe('');
  });

  describe('byte ranges', () => {
    // The stored object is 12 bytes: "source bytes".
    const ranged = async (range: string) => {
      const { request } = createEnvironment(png());
      return request(SOURCE_KEY, { headers: { Range: range } });
    };

    test.each([
      ['a closed range', 'bytes=2-5', '2-5/12', 4],
      ['an open-ended range', 'bytes=4-', '4-11/12', 8],
      ['a suffix', 'bytes=-4', '8-11/12', 4],
      ['a suffix longer than the object', 'bytes=-100', '0-11/12', 12],
      ['an end past the object', 'bytes=8-100', '8-11/12', 4],
    ])(
      'answers %s with 206 and a Content-Range that fits the object',
      async (_name, range, contentRange, length) => {
        const response = await ranged(range);
        expect(response.status).toBe(206);
        expect(response.headers.get('Content-Range')).toBe(`bytes ${contentRange}`);
        expect(response.headers.get('Content-Length')).toBe(String(length));
      },
    );

    test('answers a range that starts past the end with 416, not an impossible Content-Range', async () => {
      const response = await ranged('bytes=50-60');
      expect(response.status).toBe(416);
      expect(response.headers.get('Content-Range')).toBe('bytes */12');
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    test('answers a range of an empty object with 416', async () => {
      const { request } = createEnvironment({
        [SOURCE_KEY]: { bytes: new Uint8Array(), contentType: 'image/png' },
      });
      const response = await request(SOURCE_KEY, { headers: { Range: 'bytes=-5' } });
      expect(response.status).toBe(416);
      expect(response.headers.get('Content-Range')).toBe('bytes */0');
    });

    test('answers a ranged HEAD with the headers and no body', async () => {
      const { request } = createEnvironment(png());
      const response = await request(SOURCE_KEY, {
        method: 'HEAD',
        headers: { Range: 'bytes=2-5' },
      });
      expect(response.status).toBe(206);
      expect(response.headers.get('Content-Range')).toBe('bytes 2-5/12');
      expect(await response.text()).toBe('');
    });
  });

  test('renders a variant once, stores it under its own path, and reads it afterwards', async () => {
    const { request, writes, transforms } = createEnvironment(png());

    const first = await request(AVIF_KEY);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('resized to 960');
    expect(first.headers.get('Content-Type')).toBe('image/avif');
    expect(first.headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect(transforms).toEqual([{ width: 960, fit: 'scale-down', format: 'image/avif' }]);
    // The object is stored at the path that was requested, before the answer is sent.
    expect(writes).toEqual([{ key: AVIF_KEY, contentType: 'image/avif', cacheControl: IMMUTABLE }]);

    const second = await request(AVIF_KEY);
    expect(await second.text()).toBe('resized to 960');
    expect(second.headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect(transforms).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });

  test('does not call a variant stored when storing it failed', async () => {
    const { request, environment, transforms } = createEnvironment(png());
    const put = environment.BUCKET.put;
    environment.BUCKET.put = async () => {
      throw new Error('R2 is unavailable');
    };
    const unstored = await request(AVIF_KEY);
    expect(await unstored.text()).toBe('resized to 960');
    expect(unstored.headers.get('Cache-Control')).toBe('public, max-age=300');

    environment.BUCKET.put = put;
    expect((await request(AVIF_KEY)).headers.get('Cache-Control')).toBe(IMMUTABLE);
    expect(transforms).toHaveLength(2);
  });

  test('refuses anything that is not a source or a listed variant, without rendering', async () => {
    const { request, reads, writes, transforms } = createEnvironment(png());
    for (const key of [
      `variants/${SOURCE_KEY}/w640-q85.avif`,
      `variants/${SOURCE_KEY}/w960-q85.png`,
      `variants/${SOURCE_KEY}/w800-h128-cover-q35.png`,
      'variants/other/0123456789abcdef/source.png/w960-q85.avif',
      'images/%E0%A4%A',
      '',
    ]) {
      const response = await request(key);
      expect(response.status).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    for (const query of ['?w=960', '?w=641&h=77&fit=cover&q=33&format=png', '?v=1', '?']) {
      for (const key of [SOURCE_KEY, AVIF_KEY]) {
        const response = await request(`${key}${query}`);
        expect(response.status).toBe(query === '?' ? 200 : 400);
        if (query !== '?') expect(response.headers.get('Cache-Control')).toBe('no-store');
      }
    }
    expect(transforms).toHaveLength(1);
    expect(writes.map((write) => write.key)).toEqual([AVIF_KEY]);
    expect(reads.filter((key) => !key.includes(SOURCE_KEY))).toEqual([]);

    expect((await request('images/ffffffffffffffff/source.png')).status).toBe(404);
    expect(
      (await request('variants/images/ffffffffffffffff/source.png/w960-q85.avif')).status,
    ).toBe(404);

    const post = await request(SOURCE_KEY, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
    expect(post.headers.get('Cache-Control')).toBe('no-store');
  });

  test('has no variants of a file it cannot resize', async () => {
    const key = 'images/0123456789abcdef/source.mp4';
    const { request, writes, transforms } = createEnvironment({
      [key]: { bytes: new TextEncoder().encode('video'), contentType: 'video/mp4' },
    });
    expect(await (await request(key)).text()).toBe('video');
    expect((await request(`variants/${key}/w960-q85.webp`)).status).toBe(404);
    expect(transforms).toEqual([]);
    expect(writes).toEqual([]);
  });

  const failures: Record<string, () => { response: () => Response; contentType: () => string }> = {
    throws: () => {
      throw new Error('IMAGES_TRANSFORM_ERROR 9422: transformation limit reached');
    },
    'answers with an error status': () => ({
      response: () => new Response('limit reached', { status: 429 }),
      contentType: () => 'image/avif',
    }),
    'returns something that is not an image': () => ({
      response: () => new Response('<html>error</html>'),
      contentType: () => 'text/html',
    }),
    'returns nothing': () => ({
      response: () => new Response(''),
      contentType: () => 'image/avif',
    }),
  };

  for (const [description, fail] of Object.entries(failures)) {
    test(`serves the source, briefly and unstored, when the transform ${description}`, async () => {
      const { request, writes, transforms, failure } = createEnvironment(png());
      failure.current = fail;

      const fallback = await request(AVIF_KEY);
      expect(fallback.status).toBe(200);
      expect(await fallback.text()).toBe('source bytes');
      expect(fallback.headers.get('Content-Type')).toBe('image/png');
      expect(fallback.headers.get('Cache-Control')).toBe('public, max-age=300');
      expect(writes).toEqual([]);

      // Nothing was stored, so the next request renders, and that one is kept.
      failure.current = null;
      const recovered = await request(AVIF_KEY);
      expect(await recovered.text()).toBe('resized to 960');
      expect(recovered.headers.get('Cache-Control')).toBe(IMMUTABLE);
      expect(transforms).toHaveLength(2);
      expect(writes.map((write) => write.key)).toEqual([AVIF_KEY]);
    });
  }
});

describe('ensureImageVariant', () => {
  const answer = (status: number, cacheControl: string | null) => async (url: string) => ({
    url,
    status,
    headers: { get: () => cacheControl },
    arrayBuffer: async () => new ArrayBuffer(0),
  });

  test('asks the image host for the variant and trusts only an immutable answer', async () => {
    const urls: string[] = [];
    const stored = answer(200, IMMUTABLE);
    expect(
      await ensureImageVariant(AVIF_KEY, async (url) => {
        urls.push(url);
        return stored(url);
      }),
    ).toBe(true);
    expect(urls).toEqual([`${IMAGE_RENDER_HOST}/${AVIF_KEY}`]);

    // The source served in place of a failed transform, and every error, mean "not stored".
    expect(await ensureImageVariant(AVIF_KEY, answer(200, 'public, max-age=300'))).toBe(false);
    expect(await ensureImageVariant(AVIF_KEY, answer(404, 'no-store'))).toBe(false);
    expect(await ensureImageVariant(AVIF_KEY, answer(500, null))).toBe(false);
  });
});
