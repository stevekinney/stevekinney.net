import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

import {
  directoryExists,
  generatedContentEnhancementsDirectory,
  websiteBuildRoot,
} from './content-paths.ts';

const metadataSchema = z.object({
  hash: z.string(),
  files: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
});

const readGeneratedEnhancementFiles = async (sourceDirectory: string): Promise<string[]> => {
  const metadataPath = path.join(sourceDirectory, '.build-metadata.json');
  const metadata = metadataSchema.parse(JSON.parse(await readFile(metadataPath, 'utf8')));
  const files = Object.keys(metadata.files).sort();
  for (const filename of files) {
    if (path.basename(filename) !== filename) {
      throw new Error(`Invalid generated enhancement filename '${filename}'.`);
    }
    const bytes = await readFile(path.join(sourceDirectory, filename));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== metadata.files[filename]) {
      throw new Error(`Generated enhancement digest mismatch for '${filename}'.`);
    }
  }
  return files;
};

/**
 * Copies the enhancement bundle into `<buildRoot>/generated/content-enhancements`. The static
 * adapter output is what gets deployed, so a build without it has nothing to sync into. Each file
 * is copied beside its destination and renamed over it, so a file is never missing or half written,
 * and files the bundle no longer lists are removed afterwards.
 */
export const syncGeneratedAssets = async (
  sourceDirectory = generatedContentEnhancementsDirectory,
  buildRoot = websiteBuildRoot,
): Promise<void> => {
  if (!(await directoryExists(sourceDirectory))) {
    throw new Error(`Generated content enhancement assets are missing at ${sourceDirectory}.`);
  }

  const files = await readGeneratedEnhancementFiles(sourceDirectory);
  if (!(await directoryExists(buildRoot))) {
    throw new Error(`Static adapter output is missing at ${buildRoot}.`);
  }

  const targetPath = path.resolve(buildRoot, 'generated', 'content-enhancements');
  await mkdir(targetPath, { recursive: true });
  await Promise.all(
    files.map(async (filename) => {
      const temporaryPath = path.join(targetPath, `.${filename}.${process.pid}.tmp`);
      await cp(path.join(sourceDirectory, filename), temporaryPath);
      await rename(temporaryPath, path.join(targetPath, filename));
    }),
  );

  const wanted = new Set(files);
  await Promise.all(
    (await readdir(targetPath))
      .filter((entry) => !wanted.has(entry))
      .map((entry) => rm(path.join(targetPath, entry), { recursive: true, force: true })),
  );
};
