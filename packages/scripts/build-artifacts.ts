import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Stable byte digest used for artifact names and cache integrity checks. */
export const hashArtifact = (contents: string | Uint8Array): string =>
  createHash('sha256').update(contents).digest('hex');

/** Orders strings by UTF-16 code unit, the same on every machine, unlike `localeCompare`. */
export const compareByCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

/** Publish complete bytes without changing an unchanged artifact's timestamp. */
export const writeArtifact = async (
  filePath: string,
  contents: string | Uint8Array,
): Promise<boolean> => {
  const bytes = Buffer.from(contents);
  try {
    // A different size is a different file, so the existing bytes (up to 20 MB) are only read
    // when the sizes agree and the contents have to be compared.
    if ((await stat(filePath)).size === bytes.length && (await readFile(filePath)).equals(bytes))
      return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.temporary`;
  try {
    await writeFile(temporaryPath, bytes);
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
  return true;
};

/** Cache metadata is disposable; malformed JSON is a cache miss. */
export const readCache = async (filePath: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT')
      return null;
    throw error;
  }
};

export const verifyArtifact = async (filePath: string, digest: string): Promise<boolean> => {
  try {
    return hashArtifact(await readFile(filePath)) === digest;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
};
