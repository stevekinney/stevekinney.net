import { describe, expect, test } from 'bun:test';

import {
  IMAGE_HOST,
  avifImageUrl,
  avifSourceSet,
  imageObjectKeys,
  normalizeImageManifest,
  originalImageUrl,
  parseImageManifest,
} from '@stevekinney/utilities/image-manifest';

import {
  IMAGE_BUCKET,
  ImageStorageError,
  assertImageStorageAccess,
  deleteImageObject,
  imageObjectExists,
  putImageObject,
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
  const entry = { hash: '0123456789abcdef', width: 1600, height: 900, avif: [480, 1024] };

  test('derives every URL from the hash, the source extension, and the one host', () => {
    expect(originalImageUrl('writing/assets/Photo.final.JPG', entry)).toBe(
      `${IMAGE_HOST}/images/0123456789abcdef/original.jpg`,
    );
    expect(avifImageUrl(entry, 480)).toBe(`${IMAGE_HOST}/images/0123456789abcdef/avif-480w.avif`);
    expect(avifSourceSet(entry)).toBe(
      `${IMAGE_HOST}/images/0123456789abcdef/avif-480w.avif 480w, ${IMAGE_HOST}/images/0123456789abcdef/avif-1024w.avif 1024w`,
    );
    expect(imageObjectKeys('courses/a.b/assets/diagram.svg', { ...entry, avif: [] })).toEqual([
      'images/0123456789abcdef/original.svg',
    ]);
    expect(imageObjectKeys('writing/assets/photo.png', entry)).toEqual([
      'images/0123456789abcdef/original.png',
      'images/0123456789abcdef/avif-480w.avif',
      'images/0123456789abcdef/avif-1024w.avif',
    ]);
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

  test('deletes through wrangler and reports a failed command', async () => {
    const { runner, calls } = recordingRunner();
    await deleteImageObject('images/abc/avif-480w.avif', runner);
    expect(calls[0]?.args).toEqual([
      'r2',
      'object',
      'delete',
      `${IMAGE_BUCKET}/images/abc/avif-480w.avif`,
      '--remote',
    ]);

    const failing = recordingRunner(1, 'object not found');
    await expect(deleteImageObject('images/abc/original.png', failing.runner)).rejects.toThrow(
      'Failed to delete images/abc/original.png:\nobject not found',
    );
    await expect(
      putImageObject('images/abc/original.png', Buffer.alloc(0), 'image/png', failing.runner),
    ).rejects.toBeInstanceOf(ImageStorageError);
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
    expect(requests).toEqual([`HEAD ${IMAGE_HOST}/images/abc/original.png`]);
    expect(await imageObjectExists('images/abc/original.png', respond(404))).toBe(false);
    expect(await imageObjectExists('images/abc/original.png', respond(429, 429, 200), 0)).toBe(
      true,
    );
    await expect(imageObjectExists('images/abc/original.png', respond(503))).rejects.toThrow(
      'Unexpected status 503',
    );
  });
});
