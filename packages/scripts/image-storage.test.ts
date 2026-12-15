import { describe, expect, test } from 'bun:test';

import {
  IMAGE_HOST,
  IMAGE_RENDER_HOST,
  avifSourceSet,
  normalizeImageManifest,
  parseImageManifest,
  publishedImageUrl,
  resizedImageUrl,
  sourceImageUrl,
} from '@stevekinney/utilities/image-manifest';

import {
  IMAGE_BUCKET,
  ImageStorageError,
  assertImageStorageAccess,
  ensureImageVariant,
  fetchImageObject,
  imageObjectExists,
  putImageObject,
  runCommand,
  type WranglerRunner,
} from './image-storage.ts';

const recordingRunner = (
  exitCode = 0,
  output = '',
): { runner: WranglerRunner; calls: { args: readonly string[]; input?: Buffer }[] } => {
  const calls: { args: readonly string[]; input?: Buffer }[] = [];
  return {
    calls,
    runner: async (args, input) => {
      calls.push({ args, input });
      return { exitCode, output };
    },
  };
};

describe('image manifest URLs', () => {
  const entry = { hash: '0123456789abcdef', width: 1600, height: 900, avif: [480, 960] };

  test('derives every URL from the hash, the source extension, and the one host', () => {
    const source = `${IMAGE_HOST}/images/0123456789abcdef/source.jpg`;
    const variants = `${IMAGE_HOST}/variants/images/0123456789abcdef/source.jpg`;
    expect(sourceImageUrl('writing/assets/Photo.final.JPG', entry)).toBe(source);
    expect(resizedImageUrl('writing/assets/Photo.final.JPG', entry, { width: 800 })).toBe(
      `${variants}/w800-q85.webp`,
    );
    expect(() => resizedImageUrl('writing/assets/Photo.final.JPG', entry, { width: 640 })).toThrow(
      'no 640px image variant',
    );
    expect(avifSourceSet('writing/assets/Photo.final.JPG', entry)).toBe(
      `${variants}/w480-q85.avif 480w, ${variants}/w960-q85.avif 960w`,
    );
  });

  test('links a resized image at the published width and everything else as stored', () => {
    expect(publishedImageUrl('writing/assets/photo.png', entry)).toBe(
      `${IMAGE_HOST}/variants/images/0123456789abcdef/source.png/w1600-q85.webp`,
    );
    expect(publishedImageUrl('courses/a.b/assets/diagram.svg', { ...entry, avif: [] })).toBe(
      `${IMAGE_HOST}/images/0123456789abcdef/source.svg`,
    );
  });

  test('accepts only the current format', () => {
    expect(parseImageManifest({ version: 2, images: { 'a.png': entry } })).not.toBeNull();
    expect(parseImageManifest({ version: 1, images: {} })).toBeNull();
    expect(
      parseImageManifest({
        version: 2,
        images: { 'a.png': { ...entry, avif: [{ width: 480, url: 'https://example.com' }] } },
      }),
    ).toBeNull();
  });

  test('writes images sorted by path with one property order and no empty properties', () => {
    const normalized = normalizeImageManifest({
      version: 2,
      images: {
        'writing/b.mp4': { videoMimeType: 'video/mp4', avif: [], height: 0, width: 0, hash: 'b' },
        'courses/a.png': { lqip: 'data:image/webp;base64,AA', ...entry },
      },
    });
    expect(JSON.stringify(normalized)).toBe(
      JSON.stringify({
        version: 2,
        images: {
          'courses/a.png': { ...entry, lqip: 'data:image/webp;base64,AA' },
          'writing/b.mp4': { hash: 'b', width: 0, height: 0, avif: [], videoMimeType: 'video/mp4' },
        },
      }),
    );
  });
});

describe('image storage', () => {
  test('uploads through wrangler with the content type and the immutable cache policy', async () => {
    const { runner, calls } = recordingRunner();
    const bytes = Buffer.from('image bytes');
    await putImageObject('images/abc/original.png', bytes, 'image/png', runner);
    expect(calls).toEqual([
      {
        args: [
          'r2',
          'object',
          'put',
          `${IMAGE_BUCKET}/images/abc/original.png`,
          '--remote',
          '--pipe',
          '--content-type',
          'image/png',
          '--cache-control',
          'public, max-age=31536000, immutable',
        ],
        input: bytes,
      },
    ]);
  });

  test('reports a failed upload', async () => {
    const failing = recordingRunner(1, 'bucket not found');
    const failure = putImageObject(
      'images/abc/source.png',
      Buffer.alloc(0),
      'image/png',
      failing.runner,
    );
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow(
      'Failed to upload images/abc/source.png:\nbucket not found',
    );
  });

  test('explains how to authenticate when wrangler cannot reach the bucket', async () => {
    await expect(assertImageStorageAccess(recordingRunner().runner)).resolves.toBeUndefined();

    const failing = recordingRunner(1, 'Not logged in.');
    const failure = assertImageStorageAccess(failing.runner);
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow(/bunx wrangler login[\s\S]*CLOUDFLARE_API_TOKEN/);
    await expect(failure).rejects.toThrow('Not logged in.');
    expect(failing.calls[0]?.args).toEqual(['r2', 'bucket', 'info', IMAGE_BUCKET]);

    await expect(
      assertImageStorageAccess(async () => {
        throw new Error('spawn bunx ENOENT');
      }),
    ).rejects.toThrow('Could not run wrangler (spawn bunx ENOENT)');
  });

  test('checks existence with HEAD against the public host, retrying a rate limit', async () => {
    const requests: string[] = [];
    const respond =
      (...statuses: number[]) =>
      async (url: string, init: { method: 'HEAD' }): Promise<{ status: number }> => {
        requests.push(`${init.method} ${url}`);
        return { status: statuses.shift() ?? 500 };
      };

    expect(await imageObjectExists('images/abc/original.png', respond(200))).toBe(true);
    expect(requests).toEqual([`HEAD ${IMAGE_RENDER_HOST}/images/abc/original.png`]);
    expect(await imageObjectExists('images/abc/original.png', respond(404))).toBe(false);
    expect(await imageObjectExists('images/abc/original.png', respond(429, 429, 200), 0)).toBe(
      true,
    );
    await expect(imageObjectExists('images/abc/original.png', respond(503))).rejects.toThrow(
      'Unexpected status 503',
    );
  });

  test('stops waiting for a host that never answers', async () => {
    // A fetch that only ends when the signal it was given aborts, as a hung connection does.
    const hung = (_url: string, { signal }: { signal: AbortSignal }): Promise<never> =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      });

    const failure = imageObjectExists('images/abc/source.png', hung, 0, 20);
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow(
      `${IMAGE_RENDER_HOST}/images/abc/source.png did not answer within 0.02 seconds.`,
    );
    await expect(fetchImageObject('images/abc/source.png', hung, 0, 20)).rejects.toThrow(
      'did not answer',
    );
    await expect(ensureImageVariant('variants/x/w480-q85.webp', hung, 0, 20)).rejects.toThrow(
      'did not answer',
    );
  });

  test('counts a body that outlasts the timeout as the request not answering', async () => {
    // The headers arrive at once; the body never finishes, so only the timeout ends it.
    const slowBody = async (_url: string, { signal }: { signal: AbortSignal }) => ({
      status: 200,
      headers: { get: () => 'public, max-age=31536000, immutable' },
      arrayBuffer: () =>
        new Promise<never>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    });

    const failure = fetchImageObject('images/abc/source.png', slowBody, 0, 20);
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow('did not answer within 0.02 seconds');
    const variant = ensureImageVariant('variants/x/w480-q85.webp', slowBody, 0, 20);
    await expect(variant).rejects.toBeInstanceOf(ImageStorageError);
  });

  test('reports a failed connection as one clear error', async () => {
    const refused = async (): Promise<never> => {
      throw new TypeError('fetch failed');
    };
    const failure = fetchImageObject('images/abc/source.png', refused, 0);
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow(
      `Could not reach ${IMAGE_RENDER_HOST}/images/abc/source.png: fetch failed`,
    );
  });

  test('stops a wrangler process that outlasts its time', async () => {
    const failure = runCommand('sleep', ['30'], undefined, 50);
    await expect(failure).rejects.toBeInstanceOf(ImageStorageError);
    await expect(failure).rejects.toThrow('did not finish within 0.05 seconds');
    expect(await runCommand('echo', ['done'], undefined, 5000)).toEqual({
      exitCode: 0,
      output: 'done',
    });
  });
});

describe('parseImageManifest at the boundary', () => {
  const manifest = (entry: Record<string, unknown>) => ({
    version: 2,
    images: {
      'writing/a.png': { hash: '0123456789abcdef', width: 1, height: 1, avif: [], ...entry },
    },
  });

  test('accepts a well-formed entry', () => {
    expect(parseImageManifest(manifest({ avif: [480, 1600] }))).not.toBeNull();
  });

  test.each([
    ['a hash of the wrong length', { hash: 'abc' }],
    ['a hash that is not hexadecimal', { hash: 'zzzzzzzzzzzzzzzz' }],
    ['a fractional width', { width: 1.5 }],
    ['a negative height', { height: -1 }],
    ['an AVIF width the host does not render', { avif: [481] }],
  ])('refuses %s', (_description, entry) => {
    expect(parseImageManifest(manifest(entry))).toBeNull();
  });
});
