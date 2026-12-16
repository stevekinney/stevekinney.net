import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import sharp from 'sharp';

import type { SourceImage } from '@stevekinney/utilities/image-discovery';
import {
  createEmptyImageManifest,
  sourceObjectKey,
  type ImageManifest,
} from '@stevekinney/utilities/image-manifest';

import { manifestHashOf } from './image-sources.ts';
import {
  MAXIMUM_SOURCE_WIDTH,
  SourceTooWideError,
  TARGET_WIDTHS,
  processImage,
  type EnsureObject,
} from './sync-image.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const png = (width: number, height = 10): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: '#336699' } })
    .png()
    .toBuffer();

const stage = async (
  name: string,
  bytes: Buffer,
): Promise<{ source: SourceImage; filePath: string }> => {
  const root = await mkdtemp(path.join(tmpdir(), 'sync-image-'));
  directories.push(root);
  const filePath = path.join(root, 'writing', name);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes);
  return {
    filePath,
    source: {
      markdownFile: path.join(root, 'writing/note.md'),
      imageUrl: name,
      resolvedPath: filePath,
      repositoryRelativePath: `writing/${name}`,
    },
  };
};

const recordingBucket = (): { ensureObject: EnsureObject; uploads: string[] } => {
  const uploads: string[] = [];
  return {
    uploads,
    ensureObject: async (objectKey, contentType, body) => {
      uploads.push(`${objectKey} ${contentType} ${(await body()).length}`);
      return 1;
    },
  };
};

const options = { backfillSources: false, rebuild: false };

describe('processImage', () => {
  test('uploads a raster as it is on disk and describes it, never touching the file', async () => {
    // Wider than the widest published copy; the stored source must still be the file itself.
    const bytes = await png(4000);
    const { source, filePath } = await stage('wide.png', bytes);
    const { ensureObject, uploads } = recordingBucket();

    const result = await processImage(source, createEmptyImageManifest(), options, ensureObject);

    const hash = manifestHashOf(bytes);
    expect(uploads).toEqual([
      `${sourceObjectKey('writing/wide.png', hash)} image/png ${bytes.length}`,
    ]);
    expect((await readFile(filePath)).equals(bytes)).toBe(true);
    expect(result.entry).toMatchObject({ hash, width: 1600, height: 4, avif: [480, 960, 1600] });
    expect(result.entry.lqip).toStartWith('data:image/webp;base64,');
    expect(result).toMatchObject({ uploaded: 1, skipped: false });
  });

  test('refuses a source wider than the limit, naming it, without uploading or writing it', async () => {
    const bytes = await png(MAXIMUM_SOURCE_WIDTH + 1, 1);
    const { source, filePath } = await stage('huge.png', bytes);
    const { ensureObject, uploads } = recordingBucket();

    const error = await processImage(
      source,
      createEmptyImageManifest(),
      options,
      ensureObject,
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(SourceTooWideError);
    expect((error as Error).message).toContain('writing/huge.png');
    expect((error as Error).message).toContain(`${MAXIMUM_SOURCE_WIDTH + 1}px`);
    expect((error as Error).message).toContain(`${MAXIMUM_SOURCE_WIDTH}px`);
    expect((error as Error).message).toContain('Resize');
    expect(uploads).toEqual([]);
    expect((await readFile(filePath)).equals(bytes)).toBe(true);
  });

  test('accepts a source exactly at the limit', async () => {
    const { source } = await stage('edge.png', await png(MAXIMUM_SOURCE_WIDTH, 1));
    const { ensureObject, uploads } = recordingBucket();
    await processImage(source, createEmptyImageManifest(), options, ensureObject);
    expect(uploads).toHaveLength(1);
  });

  test('offers only the AVIF widths a smaller source can fill', async () => {
    const { source } = await stage('small.png', await png(600));
    const result = await processImage(
      source,
      createEmptyImageManifest(),
      options,
      recordingBucket().ensureObject,
    );
    expect(result.entry.avif).toEqual([480]);
    expect(result.entry.width).toBe(600);
  });

  test('skips an unchanged image without a request, unless sources are backfilled', async () => {
    const bytes = await png(600);
    const { source } = await stage('same.png', bytes);
    const manifest: ImageManifest = {
      ...createEmptyImageManifest(),
      images: {
        'writing/same.png': { hash: manifestHashOf(bytes), width: 600, height: 10, avif: [480] },
      },
    };
    const quiet = recordingBucket();
    const skipped = await processImage(source, manifest, options, quiet.ensureObject);
    expect(skipped).toMatchObject({
      skipped: true,
      uploaded: 0,
      entry: manifest.images[source.repositoryRelativePath],
    });
    expect(quiet.uploads).toEqual([]);

    const backfill = recordingBucket();
    await processImage(
      source,
      manifest,
      { ...options, backfillSources: true },
      backfill.ensureObject,
    );
    expect(backfill.uploads).toHaveLength(1);
  });

  test('describes an unchanged image again when asked to rebuild', async () => {
    const bytes = await png(1000);
    const { source } = await stage('stale.png', bytes);
    // An entry written when the site offered other widths and no placeholder.
    const manifest: ImageManifest = {
      ...createEmptyImageManifest(),
      images: {
        'writing/stale.png': { hash: manifestHashOf(bytes), width: 1000, height: 10, avif: [800] },
      },
    };
    const kept = await processImage(source, manifest, options, recordingBucket().ensureObject);
    expect(kept.entry.avif).toEqual([800]);

    const rebuilt = await processImage(
      source,
      manifest,
      { ...options, rebuild: true },
      recordingBucket().ensureObject,
    );
    expect(rebuilt.skipped).toBe(false);
    expect(rebuilt.entry.avif).toEqual([...TARGET_WIDTHS].filter((width) => width <= 1000));
    expect(rebuilt.entry.lqip).toBeDefined();
  });

  test('serves a video as stored and records its type', async () => {
    const { source } = await stage('clip.mp4', Buffer.from('not really a video'));
    const result = await processImage(
      source,
      createEmptyImageManifest(),
      options,
      recordingBucket().ensureObject,
    );
    expect(result.entry).toMatchObject({ avif: [], videoMimeType: 'video/mp4' });
  });
});
