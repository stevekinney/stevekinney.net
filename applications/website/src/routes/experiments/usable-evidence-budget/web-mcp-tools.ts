import { z } from 'zod';

import { describeVerdict } from '$lib/experiments/verdict';

import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import {
  drawn,
  formatPercent,
  formatTokens,
  percentOf,
  segments,
  termKeys,
  usable,
} from './budget';
import type { Scenario } from './budget';
import { presets, toolSearchComparison } from './presets';
import { assumedReservedOutput } from './readout-parser';
import type { ReadoutRow } from './readout-parser';
import { evaluateReadout } from './readout-verdict';
import { sampleReadout } from './sample-readout';

/** What the tools need from the page: the pasted text, and the action a visitor has. */
export type UsableEvidenceBudgetPage = {
  /** The text in the paste box right now. */
  readout: () => string;
  /** Replaces the paste box's text, as typing or pasting does. An empty string clears it. */
  setReadout: (text: string) => void;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const barOf = (scenario: Scenario): object => ({
  capacity: scenario.capacity,
  claims: Object.fromEntries(termKeys.map((key) => [key, scenario[key]])),
  claimed: drawn(scenario),
  free: usable(scenario),
  overBy: Math.max(-usable(scenario), 0),
  freeShare: Math.round(percentOf(usable(scenario), scenario.capacity) * 10) / 10,
  freeText: formatTokens(usable(scenario)),
  segments: segments(scenario).map((segment) => ({
    name: segment.name,
    tokens: segment.tokens,
    text: formatTokens(segment.tokens),
    shareOfWindow: formatPercent(percentOf(segment.tokens, scenario.capacity)),
  })),
});

const rowsOf = (rows: ReadoutRow[]): { label: string; tokens: number }[] =>
  rows.map((row) => ({ label: row.label, tokens: row.tokens }));

/** Everything the page shows: the five bars, the headline, and the result of the paste. */
const answer = (page: UsableEvidenceBudgetPage): object => {
  const text = page.readout();
  const { status, parsed, applied, yours, result, verdict } = evaluateReadout(text);

  return {
    verdict: describeVerdict(verdict),
    presets: presets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      notice: preset.notice,
      ...barOf(preset.scenario),
    })),
    headline: {
      toolSearchOffFree: usable(toolSearchComparison.off),
      toolSearchOnFree: usable(toolSearchComparison.on),
      text: `turning tool search on takes the MCP-heavy setup from ${formatTokens(usable(toolSearchComparison.off))} free to ${formatTokens(usable(toolSearchComparison.on))}`,
    },
    readout: {
      text,
      status,
      form: parsed.form,
      summary: result?.summary ?? null,
      marginMissing: result?.marginMissing ?? false,
      assumedReservedOutput,
      reportedFreeSpace: parsed.freeSpace,
      yours: yours ? { name: 'Yours', ...barOf(yours) } : null,
      deferred: applied ? rowsOf(applied.deferred) : [],
      unrecognized: applied ? rowsOf(applied.unrecognized) : [],
    },
  };
};

/** Every action on the page as a WebMCP tool. */
export const createWebMcpTools = (page: UsableEvidenceBudgetPage): ExperimentTool[] => [
  defineTool({
    name: 'get_context_budget',
    title: 'Read the budgets',
    description:
      'Reads everything the page shows: the five preset context-window bars (what each claims and leaves free, in tokens), the tool-search headline, the verdict in plain words, and the "Yours" bar with its summary built from the pasted /context readout, if any. Changes nothing.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: () => answer(page),
  }),
  defineTool({
    name: 'set_readout',
    title: 'Paste a /context readout',
    description:
      'Replaces the paste box with the output of Claude Code\'s /context (the interactive "label: 3.2k tokens (1.6%)" lines under a "190k/1000k tokens" header, or print mode\'s Markdown table) and returns what the page now shows, including the verdict (the plain answer and what to do next) and the "Yours" bar. The status is "ok", "no-header" (add the header line), or "no-category-rows" (the text is not a readout).',
    input: z.object({
      text: z
        .string()
        .min(1, 'Send the readout text. To empty the box, call clear_readout.')
        .max(200_000, 'A /context readout is a few kilobytes. Send only what it printed.')
        .describe(
          'The full text /context printed, including the header line with the used/total token pair. Replaces whatever is in the box.',
        ),
    }),
    untrustedContent: true,
    run: async ({ text }) => {
      page.setReadout(text);
      await page.settled();

      return { ok: true, ...answer(page) };
    },
  }),
  defineTool({
    name: 'load_sample_readout',
    title: 'Load the sample readout',
    description:
      'Fills the paste box with the page\'s sample /context readout, as the "Load the sample" button does, and returns what the page now shows, including the verdict and the "Yours" bar.',
    input: z.object({}),
    run: async () => {
      page.setReadout(sampleReadout);
      await page.settled();

      return { ok: true, ...answer(page) };
    },
  }),
  defineTool({
    name: 'clear_readout',
    title: 'Clear the readout',
    description:
      'Empties the paste box, which removes the "Yours" bar, and returns what the page now shows.',
    input: z.object({}),
    run: async () => {
      page.setReadout('');
      await page.settled();

      return { ok: true, ...answer(page) };
    },
  }),
];
