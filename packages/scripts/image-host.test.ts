import { describe, expect, test } from 'bun:test';

import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  avifSourceSet,
  parseImageManifest,
  publishedImageUrl,
  resizedImageUrl,
} from '@stevekinney/utilities/image-manifest';
import {
  VARIANT_WIDTHS,
  parseImageVariant,
  variantObjectKey,
  variantQuery,
} from '@stevekinney/utilities/image-variants';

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

const createEnvironment = (objects: Record<string, Stored>) => {
  const reads: string[] = [];
  const writes: { key: string; contentType: string; cacheControl: string }[] = [];
  const transforms: { width: number; fit: string; format: string }[] = [];
  type Outcome = { response: () => Response; contentType: () => string };
  /** Set to make the next transforms fail the way the function describes. */
  const failure: { current: (() => Outcome) | null } = { current: null };
  const pending: Promise<unknown>[] = [];

  const environment: Environment = {
    BUCKET: {
      get: async (key, options) => {
        reads.push(key);
        const stored = objects[key];
        if (!stored) return null;
        const etag = `"${key}"`;
        const current = options?.onlyIf?.get('If-None-Match') === etag;
        const object: StoredObject = {
          size: stored.bytes.byteLength,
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

  const request = async (path: string, init?: RequestInit): Promise<Response> => {
    const response = await handleRequest(new Request(`${HOST}/${path}`, init), environment, {
      waitUntil: (promise) => void pending.push(promise),
    });
    await Promise.all(pending);
    return response;
  };

  return { request, reads, writes, transforms, failure };
};

const png = (): Record<string, Stored> => ({
  [SOURCE_KEY]: { bytes: new TextEncoder().encode('source bytes'), contentType: 'image/png' },
});

describe('image variants', () => {
  test('have one spelling each, and the host reads exactly those', () => {
    expect(variantQuery({ width: 960 })).toBe('?w=960');
    expect(variantQuery({ width: 960, format: 'webp' })).toBe('?w=960');
    expect(variantQuery({ width: 960, format: 'avif' })).toBe('?w=960&format=avif');
    expect(() => variantQuery({ width: 640 })).toThrow('does not render 640px');

    expect(parseImageVariant('')).toBeNull();
    for (const width of VARIANT_WIDTHS) {
      expect(parseImageVariant(variantQuery({ width }))).toEqual({ width, format: 'webp' });
      expect(parseImageVariant(variantQuery({ width, format: 'avif' }))).toEqual({
        width,
        format: 'avif',
      });
    }
    expect(variantObjectKey(SOURCE_KEY, { width: 960, format: 'avif' })).toBe(
      `variants/${SOURCE_KEY}/w960-q85.avif`,
    );
  });

  test('refuse every other query, including other spellings of a listed variant', () => {
    for (const search of [
      '?w=641&h=77&fit=cover&q=33&format=png',
      '?w=640',
      '?w=961',
      '?w=960&format=png',
      '?w=960&format=webp',
      '?format=avif&w=960',
      '?width=960',
      '?w=960&q=85',
      '?w=960&h=600',
      '?w=960&fit=cover',
      '?w=960&v=1',
      '?w=960&',
      '?w=0960',
      '?format=avif',
      '?',
      '?anything',
    ]) {
      expect(parseImageVariant(search)).toBeUndefined();
    }
  });

  test('cover every URL the website builds from the manifest', () => {
    const manifestPath = path.resolve(import.meta.dir, '..', '..', 'image-manifest.json');
    const manifest = parseImageManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
    expect(manifest).not.toBeNull();
    const portrait = { hash: '889e826f59de6854', avif: [480, 800] };
    const urls = [
      resizedImageUrl('self-portrait.jpg', portrait, { width: 800 }),
      ...avifSourceSet('self-portrait.jpg', portrait).split(', '),
    ];
    for (const [sourcePath, entry] of Object.entries(manifest!.images)) {
      urls.push(publishedImageUrl(sourcePath, entry));
      if (entry.avif.length > 0) urls.push(...avifSourceSet(sourcePath, entry).split(', '));
    }
    expect(urls.length).toBeGreaterThan(1000);
    const refused = urls.filter(
      (url) => parseImageVariant(new URL(url.split(' ')[0]).search) === undefined,
    );
    expect(refused).toEqual([]);
  });
});

describe('image host', () => {
  test('serves a stored object as immutable, and answers a current copy with 304', async () => {
    const { request } = createEnvironment(png());
    const response = await request(SOURCE_KEY);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('source bytes');
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const etag = response.headers.get('ETag') as string;
    const revalidated = await request(SOURCE_KEY, { headers: { 'If-None-Match': etag } });
    expect(revalidated.status).toBe(304);

    const head = await request(SOURCE_KEY, { method: 'HEAD' });
    expect(head.headers.get('Content-Length')).toBe('12');
    expect(await head.text()).toBe('');
  });

  test('renders a variant once, stores it, and reads the stored copy afterwards', async () => {
    const { request, writes, transforms } = createEnvironment(png());
    const variantKey = `variants/${SOURCE_KEY}/w960-q85.avif`;

    const first = await request(`${SOURCE_KEY}?w=960&format=avif`);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('resized to 960');
    expect(first.headers.get('Content-Type')).toBe('image/avif');
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(transforms).toEqual([{ width: 960, fit: 'scale-down', format: 'image/avif' }]);
    expect(writes).toEqual([
      {
        key: variantKey,
        contentType: 'image/avif',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    ]);

    const second = await request(`${SOURCE_KEY}?w=960&format=avif`);
    expect(await second.text()).toBe('resized to 960');
    expect(transforms).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });

  test('refuses a variant the website does not use, without rendering or storing', async () => {
    const { request, reads, writes, transforms } = createEnvironment(png());
    for (const query of [
      '?w=641&h=77&fit=cover&q=33&format=png',
      '?w=640',
      '?w=960&format=png',
      '?format=avif&w=960',
      '?w=960&cachebuster=1',
    ]) {
      const response = await request(`${SOURCE_KEY}${query}`);
      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(reads).toEqual([]);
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

      const fallback = await request(`${SOURCE_KEY}?w=960&format=avif`);
      expect(fallback.status).toBe(200);
      expect(await fallback.text()).toBe('source bytes');
      expect(fallback.headers.get('Content-Type')).toBe('image/png');
      expect(fallback.headers.get('Cache-Control')).toBe('public, max-age=300');
      expect(writes).toEqual([]);

      // Nothing was stored, so the next request renders, and that one is kept.
      failure.current = null;
      const recovered = await request(`${SOURCE_KEY}?w=960&format=avif`);
      expect(await recovered.text()).toBe('resized to 960');
      expect(recovered.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(transforms).toHaveLength(2);
      expect(writes.map((write) => write.key)).toEqual([`variants/${SOURCE_KEY}/w960-q85.avif`]);
    });
  }

  test('serves files it cannot resize as stored', async () => {
    const key = 'images/0123456789abcdef/source.mp4';
    const { request, writes, transforms } = createEnvironment({
      [key]: { bytes: new TextEncoder().encode('video'), contentType: 'video/mp4' },
    });
    const response = await request(`${key}?w=960`);
    expect(await response.text()).toBe('video');
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(transforms).toEqual([]);
    expect(writes).toEqual([]);
  });

  test('refuses everything that is not a read of a published image', async () => {
    const { request, reads } = createEnvironment(png());
    expect((await request('images/ffffffffffffffff/source.png')).status).toBe(404);
    expect((await request('images/ffffffffffffffff/source.png?w=960')).status).toBe(404);
    reads.length = 0;

    expect((await request('')).status).toBe(404);
    const hidden = await request(`variants/${SOURCE_KEY}/w960-q85.webp`);
    expect(hidden.status).toBe(404);
    expect(hidden.headers.get('Cache-Control')).toBe('no-store');
    expect((await request('images/%E0%A4%A')).status).toBe(404);
    expect(reads).toEqual([]);

    const post = await request(SOURCE_KEY, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
    expect(post.headers.get('Cache-Control')).toBe('no-store');
  });
});
