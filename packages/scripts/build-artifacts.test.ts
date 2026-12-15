import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';
import { writeArtifact } from './build-artifacts.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('writeArtifact', () => {
  test('leaves an identical file alone and replaces a different one', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artifact-'));
    directories.push(directory);
    const file = path.join(directory, 'a.txt');
    await writeFile(file, 'same');
    await utimes(file, new Date(1000), new Date(1000));

    expect(await writeArtifact(file, 'same')).toBe(false);
    expect((await stat(file)).mtimeMs).toBe(1000);

    expect(await writeArtifact(file, 'longer')).toBe(true);
    expect(await readFile(file, 'utf8')).toBe('longer');

    expect(await writeArtifact(file, 'other!')).toBe(true);
    expect(await readFile(file, 'utf8')).toBe('other!');
  });
});

describe('compareByCodeUnit', () => {
  test('puts uppercase before lowercase and is independent of locale', () => {
    expect(['a', 'B', '_'].sort(compareByCodeUnit)).toEqual(['B', '_', 'a']);
  });
});
