import { createDetailedTranscriptReader } from '$lib/experiments/claude-code-transcript';
import type { SourceFile } from '$lib/experiments/dropped-files';
import { readLines } from '$lib/experiments/read-lines';

import { calibrate } from './calibrate';
import type { CalibrationResult } from './calibrate';
import type { ModelPrice } from './pricing';

/** Whether a path names a Claude Code session, which is saved as one `.jsonl` file. */
export const isTranscript = (path: string): boolean => path.toLowerCase().endsWith('.jsonl');

export const NO_TRANSCRIPTS_MESSAGE =
  'That didn’t include any `.jsonl` files. Claude Code saves each session as one.';

/**
 * Reads session files the way the page's drop zone does, and turns them into
 * the numbers the scenario takes. `onProgress` hears each file as it starts.
 */
export const readSessionFiles = async (
  files: readonly SourceFile[],
  models: readonly ModelPrice[],
  now: number,
  onProgress: (current: number, total: number) => void = () => {},
): Promise<CalibrationResult> => {
  onProgress(1, files.length);
  // The detailed reader keeps each response's cache-write split, which sets the cache lifetime.
  const reader = createDetailedTranscriptReader();

  for (const [index, { file, path }] of files.entries()) {
    onProgress(index + 1, files.length);

    const fileReader = reader.readFile(path);
    await readLines(file.stream(), fileReader.addLine);
    fileReader.finish();
  }

  return calibrate(reader.summarize(), models, now);
};
