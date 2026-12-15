import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { repositoryRoot } from '../content-paths.ts';

import type { TurboRunSummary } from './types.ts';

const turboRunsDirectory = path.resolve(repositoryRoot, '.turbo', 'runs');

type SummarySelection = {
  /** `TURBO_SUMMARY_FILE`: an explicit path, used as given. */
  summaryFile?: string | undefined;
  /** `TURBO_RUN_ID`: the id of the run, which Turbo uses as the summary's file name. */
  runId?: string | undefined;
  directory?: string;
};

/**
 * Picks the summary to read: an explicit `TURBO_SUMMARY_FILE` first, then the file for
 * `TURBO_RUN_ID`, and only without either the most recently modified file in `.turbo/runs`. The
 * newest-file fallback is a guess that can pick another run's summary on a machine that has run
 * Turbo more than once, so CI should set one of the first two.
 */
export const findTurboSummaryPath = async (
  selection: SummarySelection = {
    summaryFile: process.env.TURBO_SUMMARY_FILE,
    runId: process.env.TURBO_RUN_ID,
  },
): Promise<string | null> => {
  if (selection.summaryFile) {
    return selection.summaryFile;
  }

  const directory = selection.directory ?? turboRunsDirectory;
  if (selection.runId) {
    return path.resolve(directory, `${selection.runId}.json`);
  }

  try {
    const files = await readdir(directory);
    const summaryFiles = files.filter((fileName) => fileName.endsWith('.json'));
    if (summaryFiles.length === 0) {
      return null;
    }

    const filesWithStats = await Promise.all(
      summaryFiles.map(async (fileName) => {
        const filePath = path.resolve(directory, fileName);
        return {
          filePath,
          modifiedTime: (await stat(filePath)).mtimeMs,
        };
      }),
    );

    filesWithStats.sort((left, right) => right.modifiedTime - left.modifiedTime);
    return filesWithStats[0]?.filePath ?? null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }

    throw error;
  }
};

export type LatestTurboSummary = {
  summaryPath: string | null;
  summary: TurboRunSummary | null;
};

/**
 * Locates the most recent Turbo run summary JSON and parses it, or returns
 * `{ summaryPath: null, summary: null }` if no summary is available.
 * Honours `TURBO_SUMMARY_FILE`, then `TURBO_RUN_ID`, before falling back to the newest file.
 */
export const readLatestTurboSummary = async (): Promise<LatestTurboSummary> => {
  const summaryPath = await findTurboSummaryPath();
  if (!summaryPath) {
    return { summaryPath: null, summary: null };
  }

  const summary = JSON.parse(await readFile(summaryPath, 'utf8')) as TurboRunSummary;
  return { summaryPath, summary };
};
