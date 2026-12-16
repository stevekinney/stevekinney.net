import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  createEmptyImageManifest,
  parseImageManifest,
  sourceObjectKey,
  type ImageManifest,
  type ImageManifestEntry,
} from '@stevekinney/utilities/image-manifest';

import { mapWithConcurrency } from './image-repository.ts';
import { ImageStorageError } from './image-storage.ts';

/**
 * Source files live in the bucket, not in git. This module compares the three places a file's
 * bytes are described: the manifest's hash, the bucket's source object, and a local copy when
 * there is one.
 */

/** Returns the bytes of a bucket object, or null when the bucket has no such object. */
export type SourceFetcher = (objectKey: string) => Promise<Buffer | null>;

export const digestOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** The manifest stores the first 16 hex characters of the digest. */
export const manifestHashOf = (bytes: Buffer): string => digestOf(bytes).slice(0, 16);

export const matchesManifestHash = (bytes: Buffer, entry: Pick<ImageManifestEntry, 'hash'>) =>
  digestOf(bytes).startsWith(entry.hash) && entry.hash.length === 16;

/**
 * Reads the manifest, refusing one that is not in the current format: treating an unreadable
 * manifest as empty would re-upload every image. With `createIfMissing`, a file that does not exist
 * yet is an empty manifest.
 */
export const readImageManifest = async (
  manifestPath: string,
  { createIfMissing = false }: { createIfMissing?: boolean } = {},
): Promise<ImageManifest> => {
  let raw: string;
  try {
    raw = await readFile(manifestPath, 'utf8');
  } catch (error) {
    if (createIfMissing && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return createEmptyImageManifest();
    }
    throw error;
  }
  const manifest = parseImageManifest(JSON.parse(raw));
  if (!manifest) {
    throw new ImageStorageError(`${manifestPath} is not a manifest in the current format.`);
  }
  return manifest;
};

/** A local file's bytes, or null when the file does not exist. */
export const readIfPresent = async (filePath: string): Promise<Buffer | null> => {
  try {
    return await readFile(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

export type SourceVerification =
  | { status: 'verified'; comparedWithLocalFile: boolean }
  /** The bucket has no source object for this entry. */
  | { status: 'missing-from-storage' }
  /** The bucket's source object is not the file the manifest describes. */
  | { status: 'storage-differs-from-manifest'; storedDigest: string }
  /** The local file is not the file the manifest describes; the manifest is stale. */
  | { status: 'local-differs-from-manifest'; localDigest: string };

/**
 * Proves the bucket holds an entry's source by downloading it and hashing it. A local copy, when
 * given, must be the same file byte for byte; without one the manifest hash is the only reference.
 */
export const verifySource = async (
  sourcePath: string,
  entry: ImageManifestEntry,
  localBytes: Buffer | null,
  fetchSource: SourceFetcher,
): Promise<SourceVerification> => {
  if (localBytes && !matchesManifestHash(localBytes, entry)) {
    return { status: 'local-differs-from-manifest', localDigest: digestOf(localBytes) };
  }

  const stored = await fetchSource(sourceObjectKey(sourcePath, entry.hash));
  if (!stored) return { status: 'missing-from-storage' };

  const storedDigest = digestOf(stored);
  const sameAsLocal = !localBytes || storedDigest === digestOf(localBytes);
  if (!sameAsLocal || !matchesManifestHash(stored, entry)) {
    return { status: 'storage-differs-from-manifest', storedDigest };
  }
  return { status: 'verified', comparedWithLocalFile: localBytes !== null };
};

export type SourcePull =
  | { status: 'written' }
  /** The file is already there and is the file the manifest describes. */
  | { status: 'already-present' }
  /** A different file is already there. It may be an unsynced edit, so it is left alone. */
  | { status: 'local-differs-from-manifest' }
  | { status: 'missing-from-storage' }
  | { status: 'storage-differs-from-manifest' };

/** Restores one source file to `targetPath` from the bucket. Never overwrites an existing file. */
export const pullSource = async (
  sourcePath: string,
  entry: ImageManifestEntry,
  targetPath: string,
  fetchSource: SourceFetcher,
): Promise<SourcePull> => {
  const existing = await readIfPresent(targetPath);
  if (existing) {
    return {
      status: matchesManifestHash(existing, entry)
        ? 'already-present'
        : 'local-differs-from-manifest',
    };
  }

  const stored = await fetchSource(sourceObjectKey(sourcePath, entry.hash));
  if (!stored) return { status: 'missing-from-storage' };
  if (!matchesManifestHash(stored, entry)) return { status: 'storage-differs-from-manifest' };

  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, stored);
  return { status: 'written' };
};

export type PullReport = {
  written: number;
  alreadyPresent: number;
  /** Local files that differ from the manifest and were left alone. */
  differing: string[];
  /** Entries that could not be pulled, each with the reason. */
  failures: string[];
};

/**
 * Pulls every entry, collecting what happened to each. A bucket or network failure on one entry is
 * recorded as that entry's failure instead of ending the whole pull.
 */
export const pullSources = async (
  entries: [string, ImageManifestEntry][],
  outputDirectory: string,
  fetchSource: SourceFetcher,
  concurrency: number,
): Promise<PullReport> => {
  const report: PullReport = { written: 0, alreadyPresent: 0, differing: [], failures: [] };

  await mapWithConcurrency(entries, concurrency, async ([sourcePath, entry]) => {
    const targetPath = path.resolve(outputDirectory, sourcePath);
    let result: SourcePull;
    try {
      result = await pullSource(sourcePath, entry, targetPath, fetchSource);
    } catch (error) {
      if (!(error instanceof ImageStorageError)) throw error;
      report.failures.push(`${sourcePath}: ${error.message}`);
      return;
    }
    switch (result.status) {
      case 'written':
        report.written++;
        break;
      case 'already-present':
        report.alreadyPresent++;
        break;
      case 'local-differs-from-manifest':
        report.differing.push(sourcePath);
        break;
      case 'missing-from-storage':
        report.failures.push(`${sourcePath}: no source object in the bucket`);
        break;
      case 'storage-differs-from-manifest':
        report.failures.push(`${sourcePath}: the bucket's source does not match the manifest hash`);
        break;
    }
  });
  return report;
};
