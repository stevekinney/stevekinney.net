import { describe, expect, test } from 'bun:test';

import {
  parseImageVariant,
  snapToVariantSize,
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
  const transforms: { width?: number; height?: number; fit: string; format: string }[] = [];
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
      input: () => ({
        transform: (transform) => ({
          output: async ({ format }) => {
            transforms.push({ ...transform, format });
            return {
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

  return { request, reads, writes, transforms };
};

const png = (): Record<string, Stored> => ({
  [SOURCE_KEY]: { bytes: new TextEncoder().encode('source bytes'), contentType: 'image/png' },
});

describe('image variants', () => {
  test('snap sizes up to the ladder and never past its largest size', () => {
    expect(snapToVariantSize('1000')).toBe(1280);
    expect(snapToVariantSize(1280)).toBe(1280);
    expect(snapToVariantSize(9000)).toBe(3840);
    expect(snapToVariantSize('0')).toBeUndefined();
    expect(snapToVariantSize('wide')).toBeUndefined();
    expect(snapToVariantSize(null)).toBeUndefined();
  });

  test('resolve equivalent queries to one stored key', () => {
    const parse = (query: string) => parseImageVariant(new URLSearchParams(query));
    expect(parse('')).toBeNull();
    expect(parse('q=80')).toBeNull();
    expect(parse('w=800&q=80')).toEqual(parse('quality=82&width=790'));
    expect(parse('w=800&fit=stretch&format=bmp&q=4')).toEqual({
      width: 800,
      quality: 10,
      format: 'webp',
    });
    expect(variantObjectKey(SOURCE_KEY, parse('h=600&w=800&fit=cover&f=avif')!)).toBe(
      `variants/${SOURCE_KEY}/w800-h640-cover-q85.avif`,
    );
  });

  test('write the query the parser reads', () => {
    expect(variantQuery({})).toBe('');
    const query = variantQuery({ width: 1024, format: 'avif', quality: 60 });
    expect(query).toBe('?w=1024&q=60&format=avif');
    expect(parseImageVariant(new URLSearchParams(query))).toEqual({
      width: 1280,
      quality: 60,
      format: 'avif',
    });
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
    const variantKey = `variants/${SOURCE_KEY}/w1280-q85.avif`;

    const first = await request(`${SOURCE_KEY}?w=1000&format=avif`);
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('resized to 1280');
    expect(first.headers.get('Content-Type')).toBe('image/avif');
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(transforms).toEqual([
      { width: 1280, height: undefined, fit: 'scale-down', format: 'image/avif' },
    ]);
    expect(writes).toEqual([
      {
        key: variantKey,
        contentType: 'image/avif',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    ]);

    const second = await request(`${SOURCE_KEY}?format=avif&w=1280`);
    expect(await second.text()).toBe('resized to 1280');
    expect(transforms).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });

  test('serves files it cannot resize as stored', async () => {
    const key = 'images/0123456789abcdef/source.mp4';
    const { request, writes, transforms } = createEnvironment({
      [key]: { bytes: new TextEncoder().encode('video'), contentType: 'video/mp4' },
    });
    const response = await request(`${key}?w=640`);
    expect(await response.text()).toBe('video');
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(transforms).toEqual([]);
    expect(writes).toEqual([]);
  });

  test('refuses everything that is not a read of a published image', async () => {
    const { request, reads } = createEnvironment(png());
    expect((await request('images/ffffffffffffffff/source.png')).status).toBe(404);
    expect((await request('images/ffffffffffffffff/source.png?w=640')).status).toBe(404);
    reads.length = 0;

    expect((await request('')).status).toBe(404);
    expect((await request(`variants/${SOURCE_KEY}/w640-q85.webp`)).status).toBe(404);
    expect((await request('images/%E0%A4%A')).status).toBe(404);
    expect(reads).toEqual([]);

    const post = await request(SOURCE_KEY, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
  });
});
