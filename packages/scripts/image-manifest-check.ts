import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { normalizePath } from '@stevekinney/utilities/frontmatter';
import { discoverAllImages } from '@stevekinney/utilities/image-discovery';
import type { ImageManifest } from '@stevekinney/utilities/image-manifest';

import { MARKDOWN_PATTERNS, mapWithConcurrency } from './image-repository.ts';
import { manifestHashOf } from './image-sources.ts';

/** Hashing reads whole files, so only a few at a time. */
const HASH_CONCURRENCY = 8;

export type ImageManifestCheck = {
  /** References that are neither on disk nor in the manifest. */
  notOnDisk: string[];
  /** Files on disk the manifest has no entry for. */
  notInManifest: string[];
  /** Files on disk whose hash is not the manifest's. */
  staleHash: string[];
  /** References to an image that is absent here but described by the manifest. */
  knownFromManifestOnly: number;
  /** Files on disk compared with the manifest. */
  checked: number;
};

/**
 * Compares the images the Markdown references with the manifest. Image files are not in git, so a
 * referenced file that is absent is fine when the manifest describes it; one the manifest does not
 * know is a broken reference. Files that are present are hashed and compared.
 */
export const checkImageManifest = async (
  repositoryRoot: string,
  manifest: ImageManifest,
): Promise<ImageManifestCheck> => {
  const toRepositoryPath = (absolutePath: string): string =>
    normalizePath(path.relative(repositoryRoot, absolutePath));

  const { images, missing } = await discoverAllImages(MARKDOWN_PATTERNS, repositoryRoot);

  const notOnDisk: string[] = [];
  let knownFromManifestOnly = 0;
  for (const entry of missing) {
    if (entry.repositoryRelativePath && manifest.images[entry.repositoryRelativePath]) {
      knownFromManifestOnly++;
      continue;
    }
    notOnDisk.push(
      `${toRepositoryPath(entry.resolvedPath)} (referenced from ${toRepositoryPath(entry.markdownFile)})`,
    );
  }

  const notInManifest: string[] = [];
  const toHash: [string, string, string][] = [];
  for (const [key, source] of images) {
    const entry = manifest.images[key];
    if (entry) toHash.push([key, source.resolvedPath, entry.hash]);
    else notInManifest.push(key);
  }

  const staleHash = (
    await mapWithConcurrency(toHash, HASH_CONCURRENCY, async ([key, resolvedPath, expected]) => {
      const currentHash = manifestHashOf(await readFile(resolvedPath));
      return currentHash === expected
        ? null
        : `${key} (manifest: ${expected}, actual: ${currentHash})`;
    })
  ).filter((line): line is string => line !== null);

  return { notOnDisk, notInManifest, staleHash, knownFromManifestOnly, checked: images.size };
};
