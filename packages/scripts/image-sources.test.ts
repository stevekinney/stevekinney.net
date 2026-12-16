import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { IMAGE_HOST, sourceImageUrl, sourceObjectKey } from '@stevekinney/utilities/image-manifest';

import {
  digestOf,
  pullSource,
  pullSources,
  verifySource,
  type SourceFetcher,
} from './image-sources.ts';
import { ImageStorageError, fetchImageObject } from './image-storage.ts';

const sourcePath = 'courses/example/assets/diagram.png';
const bytes = Buffer.from('the untouched source file');
const otherBytes = Buffer.from('a different file');
const entry = { hash: digestOf(bytes).slice(0, 16), width: 1600, height: 900, avif: [480] };

const bucketWith = (
  objects: Record<string, Buffer>,
): { fetchSource: SourceFetcher; requests: string[] } => {
  const requests: string[] = [];
  return {
    requests,
    fetchSource: async (objectKey) => {
      requests.push(objectKey);
      return objects[objectKey] ?? null;
    },
  };
};

const sourceKey = sourceObjectKey(sourcePath, entry.hash);

describe('source object keys', () => {
  test('are addressed by hash and keep the source extension', () => {
    expect(sourceKey).toBe(`images/${entry.hash}/source.png`);
    expect(sourceImageUrl(sourcePath, entry)).toBe(`${IMAGE_HOST}/images/${entry.hash}/source.png`);
  });
});

describe('verifySource', () => {
  test('passes when the bucket holds the file the manifest and the local copy describe', async () => {
    const { fetchSource, requests } = bucketWith({ [sourceKey]: bytes });
    expect(await verifySource(sourcePath, entry, bytes, fetchSource)).toEqual({
      status: 'verified',
      comparedWithLocalFile: true,
    });
    expect(await verifySource(sourcePath, entry, null, fetchSource)).toEqual({
      status: 'verified',
      comparedWithLocalFile: false,
    });
    expect(requests).toEqual([sourceKey, sourceKey]);
  });

  test('reports a source the bucket does not hold', async () => {
    const { fetchSource } = bucketWith({});
    expect(await verifySource(sourcePath, entry, bytes, fetchSource)).toEqual({
      status: 'missing-from-storage',
    });
  });

  test('reports a bucket object that is not the source, with or without a local copy', async () => {
    const { fetchSource } = bucketWith({ [sourceKey]: otherBytes });
    const expected = {
      status: 'storage-differs-from-manifest',
      storedDigest: digestOf(otherBytes),
    } as const;
    expect(await verifySource(sourcePath, entry, bytes, fetchSource)).toEqual(expected);
    expect(await verifySource(sourcePath, entry, null, fetchSource)).toEqual(expected);
  });

  test('reports a stale manifest without asking the bucket', async () => {
    const { fetchSource, requests } = bucketWith({ [sourceKey]: bytes });
    expect(await verifySource(sourcePath, entry, otherBytes, fetchSource)).toEqual({
      status: 'local-differs-from-manifest',
      localDigest: digestOf(otherBytes),
    });
    expect(requests).toEqual([]);
  });
});

describe('pullSource', () => {
  const withDirectory = async (run: (directory: string) => Promise<void>): Promise<void> => {
    const directory = await mkdtemp(path.join(tmpdir(), 'image-sources-'));
    try {
      await run(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };

  test('writes the source byte for byte, creating its directory', async () =>
    withDirectory(async (directory) => {
      const target = path.join(directory, sourcePath);
      const { fetchSource } = bucketWith({ [sourceKey]: bytes });
      expect(await pullSource(sourcePath, entry, target, fetchSource)).toEqual({
        status: 'written',
      });
      expect((await readFile(target)).equals(bytes)).toBe(true);
      expect(await pullSource(sourcePath, entry, target, fetchSource)).toEqual({
        status: 'already-present',
      });
    }));

  test('leaves a differing local file alone', async () =>
    withDirectory(async (directory) => {
      const target = path.join(directory, 'diagram.png');
      await writeFile(target, otherBytes);
      const { fetchSource, requests } = bucketWith({ [sourceKey]: bytes });
      expect(await pullSource(sourcePath, entry, target, fetchSource)).toEqual({
        status: 'local-differs-from-manifest',
      });
      expect((await readFile(target)).equals(otherBytes)).toBe(true);
      expect(requests).toEqual([]);
    }));

  test('writes nothing when the bucket has no source or the wrong one', async () =>
    withDirectory(async (directory) => {
      const target = path.join(directory, 'diagram.png');
      expect(await pullSource(sourcePath, entry, target, bucketWith({}).fetchSource)).toEqual({
        status: 'missing-from-storage',
      });
      expect(
        await pullSource(
          sourcePath,
          entry,
          target,
          bucketWith({ [sourceKey]: otherBytes }).fetchSource,
        ),
      ).toEqual({ status: 'storage-differs-from-manifest' });
      await expect(readFile(target)).rejects.toThrow();
    }));
});

describe('fetchImageObject', () => {
  const respond =
    (...responses: { status: number; body?: Buffer }[]) =>
    async (): Promise<{ status: number; arrayBuffer: () => Promise<ArrayBuffer> }> => {
      const { status, body = Buffer.alloc(0) } = responses.shift() ?? { status: 500 };
      return { status, arrayBuffer: async () => new Uint8Array(body).buffer };
    };

  test('returns the bytes, null for a missing object, and retries a rate limit', async () => {
    expect(
      (await fetchImageObject(sourceKey, respond({ status: 200, body: bytes })))?.equals(bytes),
    ).toBe(true);
    expect(await fetchImageObject(sourceKey, respond({ status: 404 }))).toBeNull();
    const retried = await fetchImageObject(
      sourceKey,
      respond({ status: 429 }, { status: 200, body: bytes }),
      0,
    );
    expect(retried?.equals(bytes)).toBe(true);
    await expect(fetchImageObject(sourceKey, respond({ status: 503 }))).rejects.toThrow(
      'Unexpected status 503 from GET',
    );
  });
});

describe('pullSources', () => {
  test('records a network failure as that image failing and still pulls the rest', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'pull-sources-'));
    try {
      const goodPath = 'courses/example/good.png';
      const brokenPath = 'courses/example/broken.png';
      const brokenEntry = { ...entry, hash: 'ffffffffffffffff' };
      const report = await pullSources(
        [
          [brokenPath, brokenEntry],
          [goodPath, entry],
        ],
        directory,
        async (objectKey) => {
          if (objectKey === sourceObjectKey(brokenPath, brokenEntry.hash)) {
            throw new ImageStorageError('https://host/broken did not answer within 30 seconds.');
          }
          return bytes;
        },
        2,
      );

      expect(report).toEqual({
        written: 1,
        alreadyPresent: 0,
        differing: [],
        failures: [`${brokenPath}: https://host/broken did not answer within 30 seconds.`],
      });
      expect((await readFile(path.join(directory, goodPath))).equals(bytes)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
