#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverAllImages } from '@stevekinney/utilities/image-discovery';
import { parseImageManifest, type ImageManifest } from '@stevekinney/utilities/image-manifest';
import { normalizePath } from '@stevekinney/utilities/frontmatter';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST_PATH = path.resolve(REPOSITORY_ROOT, 'image-manifest.json');

const MARKDOWN_PATTERNS = ['writing/**/*.md', 'courses/**/*.md', 'projects/**/*.md'];

const toRepositoryPath = (absolutePath: string): string =>
  normalizePath(path.relative(REPOSITORY_ROOT, absolutePath));

const computeHash = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16);

// Load manifest
let manifest: ImageManifest;
try {
  const raw = await readFile(MANIFEST_PATH, 'utf8');
  const parsed = parseImageManifest(JSON.parse(raw));
  if (!parsed) throw new Error('image-manifest.json is not in the current manifest format.');
  manifest = parsed;
} catch (error) {
  console.error(
    `Could not read image-manifest.json at repository root: ${(error as Error).message}`,
  );
  console.error('Run `bun run images:sync` and commit the updated manifest.');
  process.exit(1);
}

// Discover all image references
const { images: allImages, missing: missingFiles } = await discoverAllImages(
  MARKDOWN_PATTERNS,
  REPOSITORY_ROOT,
);

const notOnDisk: string[] = [];
const notInManifest: string[] = [];
const staleHash: string[] = [];

// Image files are not in git. A referenced file that is absent here is fine when the manifest
// describes it; one the manifest does not know is a broken reference.
let knownFromManifestOnly = 0;
for (const entry of missingFiles) {
  if (entry.repositoryRelativePath && manifest.images[entry.repositoryRelativePath]) {
    knownFromManifestOnly++;
    continue;
  }
  notOnDisk.push(
    `${toRepositoryPath(entry.resolvedPath)} (referenced from ${toRepositoryPath(entry.markdownFile)})`,
  );
}

// Files on disk but not in manifest, or with stale hashes
for (const [key, source] of allImages) {
  const entry = manifest.images[key];
  if (!entry) {
    notInManifest.push(key);
    continue;
  }

  const bytes = await readFile(source.resolvedPath);
  const currentHash = computeHash(bytes);
  if (entry.hash !== currentHash) {
    staleHash.push(`${key} (manifest: ${entry.hash}, actual: ${currentHash})`);
  }
}

/** Exit code for gaps `bun images:sync` closes: an image on disk the manifest lacks or has stale. */
const NEEDS_SYNC_EXIT_CODE = 2;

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
  `Image manifest check passed: ${allImages.size} images verified against local files, ${knownFromManifestOnly} known from the manifest only.`,
);
