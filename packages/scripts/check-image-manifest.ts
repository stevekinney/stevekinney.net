#!/usr/bin/env bun
import type { ImageManifest } from '@stevekinney/utilities/image-manifest';

import { MANIFEST_PATH, REPOSITORY_ROOT } from './image-repository.ts';
import { checkImageManifest } from './image-manifest-check.ts';
import { readImageManifest } from './image-sources.ts';

/** Exit code for gaps `bun images:sync` closes: an image on disk the manifest lacks or has stale. */
const NEEDS_SYNC_EXIT_CODE = 2;

let manifest: ImageManifest;
try {
  manifest = await readImageManifest(MANIFEST_PATH);
} catch (error) {
  console.error(
    `Could not read image-manifest.json at repository root: ${(error as Error).message}`,
  );
  console.error('Run `bun run images:sync` and commit the updated manifest.');
  process.exit(1);
}

const { notOnDisk, notInManifest, staleHash, knownFromManifestOnly, checked } =
  await checkImageManifest(REPOSITORY_ROOT, manifest);

if (notOnDisk.length > 0) {
  console.error(`\n${notOnDisk.length} image(s) neither on disk nor in the manifest:`);
  for (const entry of notOnDisk) console.error(`  - ${entry}`);
  console.error(
    '\nFix the reference or add the file. If you moved or renamed a Markdown file or an image ' +
      'whose bytes are not on disk, run `bun images:pull` first so the sync can record the new path.',
  );
}

if (notInManifest.length > 0) {
  console.error(`\n${notInManifest.length} image(s) not in manifest:`);
  for (const key of notInManifest) console.error(`  - ${key}`);
}

if (staleHash.length > 0) {
  console.error(`\n${staleHash.length} image(s) with stale hashes:`);
  for (const entry of staleHash) console.error(`  - ${entry}`);
}

if (notInManifest.length > 0 || staleHash.length > 0) {
  console.error('\nRun `bun images:sync` and commit the updated manifest.');
}

// A broken reference needs a person; the sync cannot fix it, so it takes precedence.
if (notOnDisk.length > 0) process.exit(1);
if (notInManifest.length > 0 || staleHash.length > 0) process.exit(NEEDS_SYNC_EXIT_CODE);

console.log(
  `Image manifest check passed: ${checked} images verified against local files, ${knownFromManifestOnly} known from the manifest only.`,
);
