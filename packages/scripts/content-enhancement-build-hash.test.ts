import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { computeContentEnhancementBuildHash } from './content-enhancement-build-hash.ts';

let temporaryRoot: string;
let packageRoot: string;

const writeTextFile = async (filePath: string, contents: string): Promise<void> => {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, contents, 'utf8');
};

describe('content enhancement build hash', () => {
  beforeEach(async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'content-enhancement-hash-'));
    packageRoot = path.join(temporaryRoot, 'packages', 'content-enhancements');

    await writeTextFile(path.join(temporaryRoot, 'package.json'), '{"dependencies":{}}\n');
    await writeTextFile(path.join(temporaryRoot, 'bun.lock'), 'lockfile v1\n');
    await writeTextFile(
      path.join(packageRoot, 'package.json'),
      '{"name":"content-enhancements"}\n',
    );
    await writeTextFile(path.join(packageRoot, 'tsconfig.json'), '{"compilerOptions":{}}\n');
    await writeTextFile(path.join(packageRoot, 'src', 'content-enhancements.ts'), 'export {};\n');
  });

  afterEach(async () => {
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  test('does not depend on the order the files were created in', async () => {
    const otherRoot = await mkdtemp(path.join(os.tmpdir(), 'content-enhancement-hash-'));
    try {
      const otherPackageRoot = path.join(otherRoot, 'packages', 'content-enhancements');
      const files: Array<[string, string]> = [
        ['src/theme.css', '.copy { color: green; }\n'],
        ['src/content-enhancements.ts', 'export {};\n'],
        ['tsconfig.json', '{"compilerOptions":{}}\n'],
        ['package.json', '{"name":"content-enhancements"}\n'],
      ];
      for (const [file, contents] of [...files].reverse()) {
        await writeTextFile(path.join(otherPackageRoot, file), contents);
      }
      await writeTextFile(path.join(otherRoot, 'bun.lock'), 'lockfile v1\n');
      await writeTextFile(path.join(otherRoot, 'package.json'), '{"dependencies":{}}\n');

      await writeTextFile(path.join(packageRoot, 'src', 'theme.css'), '.copy { color: green; }\n');

      expect(await computeContentEnhancementBuildHash(otherPackageRoot, otherRoot)).toBe(
        await computeContentEnhancementBuildHash(packageRoot, temporaryRoot),
      );
    } finally {
      await rm(otherRoot, { recursive: true, force: true });
    }
  });

  test('changes when package assets or dependency files change', async () => {
    const initialHash = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);

    await writeTextFile(path.join(packageRoot, 'src', 'theme.css'), '.copy { color: green; }\n');
    const assetHash = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);

    await writeTextFile(path.join(temporaryRoot, 'bun.lock'), 'lockfile v2\n');
    const lockfileHash = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);

    expect(assetHash).not.toBe(initialHash);
    expect(lockfileHash).not.toBe(assetHash);
  });

  test('invalidates changes to shared entry point and output paths', async () => {
    const pathRecipe = path.join(temporaryRoot, 'packages/scripts/content-paths.ts');
    await writeTextFile(pathRecipe, 'export const entryPath = "first.ts";');
    const initial = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);
    await writeTextFile(pathRecipe, 'export const entryPath = "second.ts";');
    expect(await computeContentEnhancementBuildHash(packageRoot, temporaryRoot)).not.toBe(initial);
  });

  test('invalidates transitive utility and build recipe changes', async () => {
    const initial = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);
    await writeTextFile(
      path.join(temporaryRoot, 'packages/utilities/shared.ts'),
      'export const value = 1;',
    );
    const dependency = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);
    expect(dependency).not.toBe(initial);
    await writeTextFile(
      path.join(temporaryRoot, 'packages/scripts/build-artifacts.ts'),
      'export const hashArtifact = true;',
    );
    const sharedRecipe = await computeContentEnhancementBuildHash(packageRoot, temporaryRoot);
    expect(sharedRecipe).not.toBe(dependency);
    await writeTextFile(
      path.join(temporaryRoot, 'packages/scripts/content-enhancements-build.ts'),
      'export const minify = true;',
    );
    expect(await computeContentEnhancementBuildHash(packageRoot, temporaryRoot)).not.toBe(
      sharedRecipe,
    );
  });
});
