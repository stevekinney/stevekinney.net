import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createEmptyImageManifest,
  type ImageManifest,
} from '@stevekinney/utilities/image-manifest';

import { checkImageManifest } from './image-manifest-check.ts';
import { manifestHashOf } from './image-sources.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const repositoryWith = async (markdown: string, files: Record<string, Buffer>): Promise<string> => {
  const root = await mkdtemp(path.join(tmpdir(), 'image-manifest-check-'));
  directories.push(root);
  await mkdir(path.join(root, 'writing/assets'), { recursive: true });
  await writeFile(path.join(root, 'writing/note.md'), markdown);
  for (const [name, bytes] of Object.entries(files)) {
    await writeFile(path.join(root, name), bytes);
  }
  return root;
};

const entry = (bytes: Buffer): ImageManifest['images'][string] => ({
  hash: manifestHashOf(bytes),
  width: 1,
  height: 1,
  avif: [],
});

describe('checkImageManifest', () => {
  test('passes when the files on disk are the ones the manifest describes', async () => {
    const bytes = Buffer.from('image');
    const root = await repositoryWith('![](assets/a.png)', { 'writing/assets/a.png': bytes });
    const manifest = {
      ...createEmptyImageManifest(),
      images: { 'writing/assets/a.png': entry(bytes) },
    };

    expect(await checkImageManifest(root, manifest)).toEqual({
      notOnDisk: [],
      notInManifest: [],
      staleHash: [],
      knownFromManifestOnly: 0,
      checked: 1,
    });
  });

  test('reports a changed file, a file the manifest lacks, and a reference to nothing', async () => {
    const root = await repositoryWith('![](assets/a.png) ![](assets/b.png) ![](assets/c.png)', {
      'writing/assets/a.png': Buffer.from('edited'),
      'writing/assets/b.png': Buffer.from('new'),
    });
    const manifest = {
      ...createEmptyImageManifest(),
      images: { 'writing/assets/a.png': entry(Buffer.from('original')) },
    };

    const result = await checkImageManifest(root, manifest);

    expect(result.staleHash).toEqual([
      `writing/assets/a.png (manifest: ${manifestHashOf(Buffer.from('original'))}, actual: ${manifestHashOf(Buffer.from('edited'))})`,
    ]);
    expect(result.notInManifest).toEqual(['writing/assets/b.png']);
    expect(result.notOnDisk).toEqual(['writing/assets/c.png (referenced from writing/note.md)']);
  });

  test('accepts an absent file the manifest describes, as in a checkout without images', async () => {
    const root = await repositoryWith('![](assets/a.png)', {});
    const manifest = {
      ...createEmptyImageManifest(),
      images: { 'writing/assets/a.png': entry(Buffer.from('x')) },
    };

    const result = await checkImageManifest(root, manifest);

    expect(result).toMatchObject({ notOnDisk: [], knownFromManifestOnly: 1, checked: 0 });
  });
});
