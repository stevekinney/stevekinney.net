import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'bun:test';

import { findTurboSummaryPath } from './read-turbo-summary.ts';

const directories: string[] = [];

const runsDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'turbo-runs-'));
  directories.push(directory);
  await writeFile(path.join(directory, 'old.json'), '{}');
  await writeFile(path.join(directory, 'new.json'), '{}');
  await utimes(path.join(directory, 'old.json'), new Date(1000), new Date(1000));
  await utimes(path.join(directory, 'new.json'), new Date(5000), new Date(5000));
  return directory;
};

afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('findTurboSummaryPath', () => {
  test('prefers an explicit summary file over everything', async () => {
    const directory = await runsDirectory();
    expect(
      await findTurboSummaryPath({ summaryFile: '/x/summary.json', runId: 'old', directory }),
    ).toBe('/x/summary.json');
  });

  test('prefers the run id over a newer file', async () => {
    const directory = await runsDirectory();
    expect(await findTurboSummaryPath({ runId: 'old', directory })).toBe(
      path.join(directory, 'old.json'),
    );
  });

  test('falls back to the newest file by modification time', async () => {
    const directory = await runsDirectory();
    expect(await findTurboSummaryPath({ directory })).toBe(path.join(directory, 'new.json'));
  });

  test('is null when the runs directory does not exist', async () => {
    expect(await findTurboSummaryPath({ directory: '/nonexistent/turbo-runs' })).toBeNull();
  });
});
