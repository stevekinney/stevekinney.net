import type { Verdict } from '$lib/experiments/verdict';

import { formatPercent, formatTokens, percentOf, usable } from './budget';
import type { Scenario } from './budget';
import { toolSearchComparison } from './presets';
import {
  applyReadout,
  describeReadoutResult,
  parseReadout,
  scenarioFromReadout,
} from './readout-parser';
import type { AppliedReadout, ParsedReadout, ReadoutRow } from './readout-parser';

/** How far the paste got: nothing, text that is not a readout, no window size, or a full result. */
export type ReadoutStatus = 'empty' | 'no-category-rows' | 'no-header' | 'ok';

export type ReadoutEvaluation = {
  status: ReadoutStatus;
  parsed: ParsedReadout;
  applied: AppliedReadout | null;
  yours: Scenario | null;
  /** The result in one sentence, and whether the margin was counted as 0. Null unless `status` is `ok`. */
  result: { summary: string; marginMissing: boolean } | null;
  /** The answer in words, which the page and the WebMCP tools both show. */
  verdict: Verdict;
};

/** Below this share of the window, free space is worth a look. */
const lowFreeShare = 30;
/** History this large is the thing to deal with first. */
const largeHistoryShare = 40;
/** Instructions this large are worth trimming. */
const largeInstructionShare = 10;

const toolSearchLevel = toolSearchComparison.on.tools;

const sumOf = (rows: ReadoutRow[], key: string): number =>
  rows.filter((row) => row.key === key && !row.deferred).reduce((sum, row) => sum + row.tokens, 0);

const emptyVerdict: Verdict = {
  headline: 'Paste your /context output to see what your setup leaves free.',
  detail: 'The answer, and what to change first, are worked out from your own numbers.',
  steps: [
    'Run /context in Claude Code and paste everything it prints, including the top line.',
    'Or load the sample to see what a result looks like.',
  ],
};

const noRowsVerdict: Verdict = {
  headline: 'No category rows found.',
  tone: 'caution',
  detail:
    'Paste what /context prints, either the “label: 3.2k tokens (1.6%)” lines or print mode’s table.',
  steps: ['Run /context in Claude Code and paste all of it, not a summary.'],
};

const noHeaderVerdict: Verdict = {
  headline: 'The size of the window is unknown.',
  tone: 'caution',
  detail: 'There is no header line such as “190k/1000k tokens”, so the page cannot size the bar.',
  steps: ['Include the top of the /context output, where the header line is.'],
};

const stepsFor = (parsed: ParsedReadout, scenario: Scenario): string[] => {
  const { capacity } = scenario;
  const steps: string[] = [];
  const left = usable(scenario);
  const share = (tokens: number): string => formatPercent(percentOf(tokens, capacity), 0);

  if (left < 0) {
    const overCommitted = `This leaves less than the ${formatTokens(scenario.generation)} the page holds back for the reply`;
    const resident = [
      { label: 'Instructions', tokens: scenario.instructions },
      { label: 'Tool definitions', tokens: scenario.tools },
      { label: 'History', tokens: scenario.history },
    ].reduce((best, row) => (row.tokens > best.tokens ? row : best));

    if (
      resident.label === 'History' ||
      percentOf(scenario.history, capacity) >= largeHistoryShare
    ) {
      steps.push(`${overCommitted}. Compact or clear before the next large file read.`);
    } else {
      // Whether history could cover the shortfall is a subtraction, not a guess from its share.
      const shortBy = formatTokens(-left);
      const history =
        scenario.history > -left
          ? `History holds ${formatTokens(scenario.history)}, more than the ${shortBy} the window is short by, so compacting or clearing it can make room too.`
          : `History holds only ${formatTokens(scenario.history)} against the ${shortBy} the window is short by, so compacting it will not make enough room.`;

      steps.push(
        `${overCommitted}. ${resident.label} is the largest resident row at ${formatTokens(resident.tokens)} (${share(resident.tokens)}), so cut that first. ${history}`,
      );
    }
  }

  const mcp = sumOf(parsed.rows, 'mcp tools');
  if (mcp > toolSearchLevel) {
    steps.push(
      `MCP tools hold ${formatTokens(mcp)}. With tool search on, the preset setup holds ${formatTokens(toolSearchLevel)}, which would return about ${formatTokens(mcp - toolSearchLevel)}.`,
    );
  }

  if (percentOf(scenario.history, capacity) >= largeHistoryShare) {
    steps.push(
      `History is ${share(scenario.history)} of the window. Compact it, and send large file reads to subagents.`,
    );
  }

  if (percentOf(scenario.instructions, capacity) >= largeInstructionShare) {
    steps.push(
      `Instructions take ${formatTokens(scenario.instructions)} (${share(scenario.instructions)}). Trim long instruction files and skills you do not use.`,
    );
  }

  if (capacity <= 200_000 && percentOf(scenario.instructions + scenario.tools, capacity) >= 25) {
    steps.push(
      `Instructions and tools take ${share(scenario.instructions + scenario.tools)} of a ${formatTokens(capacity)} window, so trimming them matters more here than on a 1M window.`,
    );
  }

  if (steps.length === 0) {
    steps.push(
      'Nothing stands out. Free space is room to add material, not a promise that adding it helps.',
    );
  }

  return steps;
};

const detailFor = (parsed: ParsedReadout, scenario: Scenario): string => {
  const parts: string[] = [];

  if (parsed.freeSpace !== null) {
    parts.push(
      `The readout itself says ${formatTokens(parsed.freeSpace)} free, before the ${formatTokens(scenario.generation)} the page holds back for the reply.`,
    );
  }

  const largest = parsed.rows
    .filter((row) => !row.deferred && row.key !== 'autocompact buffer')
    .reduce<ReadoutRow | null>(
      (best, row) => (best && best.tokens >= row.tokens ? best : row),
      null,
    );
  if (largest) {
    parts.push(
      `The largest row is ${largest.label} at ${formatTokens(largest.tokens)} (${formatPercent(percentOf(largest.tokens, scenario.capacity), 0)} of the window).`,
    );
  }

  return parts.join(' ');
};

/** Reads the pasted text and works out the bar, the one-line result, and the answer in words. */
export const evaluateReadout = (text: string): ReadoutEvaluation => {
  const parsed = parseReadout(text);
  const applied = parsed.form === 'none' ? null : applyReadout(parsed);
  const yours = applied ? scenarioFromReadout(applied) : null;
  const result = applied && yours ? describeReadoutResult(applied, yours) : null;

  if (text.trim() === '') {
    return { status: 'empty', parsed, applied, yours, result, verdict: emptyVerdict };
  }
  if (!applied) {
    return { status: 'no-category-rows', parsed, applied, yours, result, verdict: noRowsVerdict };
  }
  if (!yours || !result) {
    return { status: 'no-header', parsed, applied, yours, result, verdict: noHeaderVerdict };
  }

  const left = usable(yours);
  const freeShare = percentOf(left, yours.capacity);

  return {
    status: 'ok',
    parsed,
    applied,
    yours,
    result,
    verdict: {
      headline: result.summary,
      tone: left < 0 ? 'problem' : freeShare < lowFreeShare ? 'caution' : 'good',
      detail: detailFor(parsed, yours),
      steps: stepsFor(parsed, yours),
    },
  };
};
