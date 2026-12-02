#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

import {
  directoryExists,
  generatedContentEnhancementsDirectory,
  websiteBuildRoot,
  websiteSvelteKitClientRoot,
} from './content-paths.ts';

const metadataSchema = z.object({
  hash: z.string(),
  files: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
});

type GeneratedAssetTarget = {
  adapter: 'client' | 'static';
  basePath: string;
  targetPath: string;
};

const generatedAssetTargets: GeneratedAssetTarget[] = [
  {
    adapter: 'static',
    basePath: websiteBuildRoot,
    targetPath: path.resolve(websiteBuildRoot, 'generated', 'content-enhancements'),
  },
  {
    adapter: 'client',
    basePath: websiteSvelteKitClientRoot,
    targetPath: path.resolve(websiteSvelteKitClientRoot, 'generated', 'content-enhancements'),
  },
];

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

/** The static adapter output is what gets deployed, so a build without it has nothing to sync into. */
const assertStaticAdapterOutput = async (
  targets: readonly GeneratedAssetTarget[],
): Promise<void> => {
  const staticTarget = targets.find((target) => target.adapter === 'static');
  if (!staticTarget) throw new Error('Missing generated asset target for the static adapter.');
  if (await directoryExists(staticTarget.basePath)) return;
  throw new Error(`Static adapter output is missing at ${staticTarget.basePath}.`);
};

export const syncGeneratedAssets = async (
  sourceDirectory = generatedContentEnhancementsDirectory,
  targets = generatedAssetTargets,
): Promise<void> => {
  const sourceExists = await directoryExists(sourceDirectory);
  if (!sourceExists) {
    throw new Error(`Generated content enhancement assets are missing at ${sourceDirectory}.`);
  }

  const files = await readGeneratedEnhancementFiles(sourceDirectory);
  await assertStaticAdapterOutput(targets);

  for (const target of targets) {
    const targetRootExists = await directoryExists(target.basePath);

    if (!targetRootExists) {
      continue;
    }

    await rm(target.targetPath, { recursive: true, force: true });
    await mkdir(target.targetPath, { recursive: true });
    await Promise.all(
      files.map((filename) =>
        cp(path.join(sourceDirectory, filename), path.join(target.targetPath, filename)),
      ),
    );
  }
};

if (import.meta.main) {
  try {
    await syncGeneratedAssets();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
