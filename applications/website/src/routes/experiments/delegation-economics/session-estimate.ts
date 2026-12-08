import type { SourceFile } from '$lib/experiments/dropped-files';
import { formatCompactTokenCount as formatTokens } from '$lib/experiments/format';
import { readLines } from '$lib/experiments/read-lines';

import { createSessionUsageCollector } from '../model-calculator/session-usage';

import { formatMinuteCount } from './display';
import { clampTo, ranges } from './scenario';
import type { Scenario } from './scenario';

/**
 * A gap between two lines longer than this is the person away from the keyboard, not the
 * session working, so it doesn't count toward the task's minutes.
 */
export const IDLE_GAP_MINUTES = 5;

const MILLISECONDS_PER_MINUTE = 60_000;

// Claude Code and Codex both stamp every line with an ISO time. Matching the text avoids parsing
// lines that carry megabytes of tool output. A timestamp quoted inside a string is escaped, so it
// doesn't match.
const TIMESTAMP = /"timestamp":\s*"(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2}))"/;

export type SessionTimes = {
  /** How many lines carried a time. */
  stamped: number;
  /** Minutes between the first and last line. */
  spanMinutes: number;
  /** The span without any stretch longer than the idle gap. */
  activeMinutes: number;
};

/** The time a line carries, in milliseconds, or `null` when it has none that can be read. */
const lineTime = (line: string): number | null => {
  const match = TIMESTAMP.exec(line);
  if (!match) return null;

  const time = Date.parse(match[1]);

  return Number.isFinite(time) ? time : null;
};

/** One timeline from line times in any order, so files that overlap count once. */
const summarizeTimes = (times: readonly number[]): SessionTimes => {
  if (times.length === 0) return { stamped: 0, spanMinutes: 0, activeMinutes: 0 };

  const sorted = [...times].sort((first, second) => first - second);
  const idle = IDLE_GAP_MINUTES * MILLISECONDS_PER_MINUTE;
  let active = 0;

  for (let index = 1; index < sorted.length; index += 1) {
    const gap = sorted[index] - sorted[index - 1];
    if (gap <= idle) active += gap;
  }

  return {
    stamped: sorted.length,
    spanMinutes: (sorted[sorted.length - 1] - sorted[0]) / MILLISECONDS_PER_MINUTE,
    activeMinutes: active / MILLISECONDS_PER_MINUTE,
  };
};

/** Collects line times across files, so subagent files that overlap count once. */
export const createTimeCollector = (): {
  addLine: (line: string) => void;
  summarize: () => SessionTimes;
} => {
  const times: number[] = [];

  return {
    addLine: (line) => {
      const time = lineTime(line);
      if (time !== null) times.push(time);
    },
    summarize: () => summarizeTimes(times),
  };
};

export type SessionEstimate = {
  /** Files that looked like a Claude Code or Codex session. */
  sessions: number;
  /** Files that did not. */
  skipped: number;
  times: SessionTimes;
  /** Output tokens across every model request. */
  outputTokens: number;
};

export type LineSource = { name: string; lines: Iterable<string> };

/** Reads every file once, for both the minutes and the output tokens. Nothing leaves the browser. */
export const createSessionEstimator = (): {
  readFile: (name: string) => { addLine: (line: string) => void; finish: () => void };
  summarize: () => SessionEstimate;
} => {
  const usage = createSessionUsageCollector();
  // One list per file, in the order the files were read, which is the order the usage collector
  // reports them in. Whether a file is a session is only known once it has been read, and a
  // stray .jsonl file with timestamps of its own must not stretch the session's minutes.
  const timesByFile: number[][] = [];

  return {
    readFile: (name) => {
      const reader = usage.readFile(name);
      const times: number[] = [];
      timesByFile.push(times);

      return {
        addLine: (line) => {
          reader.addLine(line);

          const time = lineTime(line);
          if (time !== null) times.push(time);
        },
        finish: () => {
          reader.finish();
        },
      };
    },
    summarize: () => {
      const summary = usage.summarize();
      const recognized = summary.files.map((file) => file.format !== null);
      const sessions = recognized.filter(Boolean).length;

      return {
        sessions,
        skipped: summary.files.length - sessions,
        times: summarizeTimes(
          timesByFile.flatMap((times, index) => (recognized[index] ? times : [])),
        ),
        outputTokens: summary.total.output,
      };
    },
  };
};

export const readSessionEstimate = async (
  files: readonly SourceFile[],
  onFileStart?: (index: number) => void,
): Promise<SessionEstimate> => {
  const estimator = createSessionEstimator();

  for (const [index, { file, path }] of files.entries()) {
    onFileStart?.(index);

    const reader = estimator.readFile(path);
    await readLines(file.stream(), reader.addLine);
    reader.finish();
  }

  return estimator.summarize();
};

export type EstimateFill = {
  /** What to change in the scenario. Empty when nothing could be read. */
  patch: Partial<Scenario>;
  /** What happened, in words, including what stays the reader's own estimate. */
  message: string;
};

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * Turns what a session shows into scenario inputs. The session's active minutes are the task's
 * minutes in one session. Its output tokens are the solo session's output, which is the output
 * per worker times the workers, so each worker gets its share. The serial share and integration
 * minutes can't be read from a transcript, so they stay as they are.
 */
export const estimateFill = (estimate: SessionEstimate, workers: number): EstimateFill => {
  if (estimate.sessions === 0) {
    return {
      patch: {},
      message:
        'Those files didn’t look like Claude Code or Codex sessions, so nothing changed. Drop a .jsonl session file.',
    };
  }

  const patch: Partial<Scenario> = {};
  const parts: string[] = [];
  const caps: string[] = [];
  const minutes = Math.round(estimate.times.activeMinutes);

  if (estimate.times.stamped > 1 && minutes > 0) {
    patch.soloMinutes = clampTo(ranges.soloMinutes, minutes);
    parts.push(`${formatMinuteCount(patch.soloMinutes)} active minutes`);

    if (minutes > ranges.soloMinutes.typedMax) {
      caps.push(
        `Task minutes are capped at ${formatMinuteCount(ranges.soloMinutes.typedMax)}, so the session’s time is understated.`,
      );
    }
  }

  if (estimate.outputTokens > 0) {
    const perWorker = Math.round(estimate.outputTokens / Math.max(1, workers));
    patch.outputTokens = clampTo(ranges.outputTokens, perWorker);
    parts.push(`${formatTokens(estimate.outputTokens)} output tokens`);

    if (perWorker > ranges.outputTokens.typedMax) {
      caps.push(
        `Output per worker is capped at ${formatTokens(ranges.outputTokens.typedMax)}, so the session’s output is understated.`,
      );
    }
  }

  const read = `Read ${plural(estimate.sessions, 'session')}`;

  if (parts.length === 0) {
    return {
      patch: {},
      message: `${read}, but found no timestamps or output tokens, so nothing changed.`,
    };
  }

  const filled = [
    patch.soloMinutes === undefined ? null : 'Task minutes in one session',
    patch.outputTokens === undefined
      ? null
      : `Output per worker (that total shared across ${plural(Math.max(1, workers), 'worker')})`,
  ].filter((name): name is string => name !== null);

  return {
    patch,
    message: `${read}: ${parts.join(' and ')}. Filled in ${filled.join(' and ')}. ${caps.map((cap) => `${cap} `).join('')}Serial share, integration minutes, and shared context are still your estimates.`,
  };
};
