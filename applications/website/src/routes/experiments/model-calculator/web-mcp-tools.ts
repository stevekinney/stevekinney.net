import { z } from 'zod';

import { blendedPrice, findModelPricing } from '$lib/experiments/model-pricing';
import type { ModelPricing } from '$lib/experiments/model-pricing';
import { describeVerdict } from '$lib/experiments/verdict';
import type { Verdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { calculateCost } from './calculate-cost';
import { readPastedText } from './read-pasted-text';
import { readSessionFiles } from './session-files';
import type { SessionUsage } from './session-usage';
import type { TokenUsage } from './token-usage';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type ModelCalculatorPage = {
  models: readonly ModelPricing[];
  /** The date the prices were last updated, as `YYYY-MM-DD`. */
  pricesUpdated: string;
  /** The page's plain answer for the counts it shows, so a tool says what the page says. */
  verdict: () => Verdict;
  usage: () => TokenUsage;
  session: () => SessionUsage | null;
  /** Replaces the token counts in the form. */
  setUsage: (usage: TokenUsage) => void;
  /** Shows a session's usage and fills the form with its totals, as dropping its files does. */
  showSession: (session: SessionUsage) => void;
  /** Shows counts that have no session behind them, and drops any loaded session. */
  showUsage: (usage: TokenUsage) => void;
  /** Loads the sample session, as the "Load the sample" button does. */
  loadSample: () => Promise<void>;
  /** Empties the counts and the session, as the "Start blank" button does. */
  startBlank: () => void;
  /** Removes the loaded session and restores the example counts. */
  clearSession: () => void;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const tokenCount = (description: string): z.ZodOptional<z.ZodNumber> =>
  z.number().int().min(0).max(1e12).optional().describe(description);

const roundCost = (cost: number): number => Math.round(cost * 1e6) / 1e6;

const comparison = (page: ModelCalculatorPage): object => {
  const usage = page.usage();
  const session = page.session();
  const usedIds = new Set(
    (session?.models ?? []).flatMap((entry) => {
      const pricing = findModelPricing(entry.model, [...page.models]);

      return pricing ? [pricing.id] : [];
    }),
  );

  return {
    verdict: describeVerdict(page.verdict()),
    tokenCounts: usage,
    pricesUpdated: page.pricesUpdated,
    currency: 'USD',
    models: page.models
      .map((model) => ({
        id: model.id,
        name: model.variant ? `${model.name} ${model.variant}` : model.name,
        provider: model.provider,
        cost: roundCost(calculateCost(usage, model)),
        pricePerMillionInputAndOutput: blendedPrice(model),
        usedInSession: usedIds.has(model.id),
      }))
      .sort((first, second) => first.cost - second.cost),
    session: session && {
      files: session.files.length,
      requests: session.requests,
      largestPrompt: session.largestPrompt,
      total: session.total,
      reportedCost: session.reportedCost,
      models: session.models.map(({ model, requests, usage: modelUsage }) => ({
        model,
        requests,
        usage: modelUsage,
      })),
    },
  };
};

export const createWebMcpTools = (page: ModelCalculatorPage): ExperimentTool[] => [
  defineTool({
    name: 'get_cost_comparison',
    title: 'Read the cost comparison',
    description:
      "Returns the page's plain answer (the cheapest model that fits and what to do next), the token counts the page is pricing, what they cost in US dollars on every model in the catalog (cheapest first), and a summary of the loaded session if there is one.",
    input: z.object({}),
    readOnly: true,
    // A loaded session's model names come from the visitor's file.
    untrustedContent: true,
    run: () => comparison(page),
  }),
  defineTool({
    name: 'set_token_counts',
    title: 'Price token counts',
    description:
      'Sets the token counts in the form and returns what they cost on every model, cheapest first. Counts are whole tokens, not thousands or millions. A count left out keeps its current value.',
    input: z.object({
      uncachedInput: tokenCount('Input tokens billed at the full input price.'),
      cacheRead: tokenCount('Input tokens read from a prompt cache.'),
      cacheWrite5m: tokenCount('Input tokens written to a five-minute cache entry.'),
      cacheWrite1h: tokenCount('Input tokens written to a one-hour cache entry.'),
      output: tokenCount('Output tokens, including reasoning tokens.'),
    }),
    run: async (counts) => {
      const current = page.usage();

      page.setUsage({
        uncachedInput: counts.uncachedInput ?? current.uncachedInput,
        cacheRead: counts.cacheRead ?? current.cacheRead,
        cacheWrite5m: counts.cacheWrite5m ?? current.cacheWrite5m,
        cacheWrite1h: counts.cacheWrite1h ?? current.cacheWrite1h,
        output: counts.output ?? current.output,
      });
      await page.settled();

      return comparison(page);
    },
  }),
  defineTool({
    name: 'price_session',
    title: 'Price a session transcript',
    description:
      'Reads Claude Code or Codex session transcripts given as text (the contents of their .jsonl files), shows their usage on the page, and returns what that usage costs on every model. Use it in place of dropping files on the page. The text is read in the browser and is not uploaded.',
    input: z.object({
      files: z
        .array(
          z.object({
            name: z.string().min(1).describe('The file name, such as session.jsonl.'),
            text: z.string().describe('The whole contents of the .jsonl file.'),
          }),
        )
        .min(1)
        .max(50)
        .describe('The transcripts to read. Usage that appears in more than one is counted once.'),
    }),
    untrustedContent: true,
    run: async ({ files }) => {
      const session = await readSessionFiles(
        files.map(({ name, text }) => ({ file: new File([text], name), path: name })),
      );

      if (session.requests === 0) {
        return { ok: false, error: 'No model usage was found in those transcripts.' };
      }

      page.showSession(session);
      await page.settled();

      return comparison(page);
    },
  }),
  defineTool({
    name: 'price_pasted_text',
    title: 'Price pasted usage',
    description:
      'Reads text a person would paste into the page: a Claude Code or Codex transcript, or the usage object of an Anthropic, OpenAI or Gemini API response (several are added together). Shows the counts on the page and returns what they cost on every model. The text is read in the browser and is not uploaded.',
    input: z.object({
      text: z
        .string()
        .min(1)
        .describe('The pasted text, such as {"input_tokens": 1200, "output_tokens": 300}.'),
    }),
    untrustedContent: true,
    run: async ({ text }) => {
      const reading = await readPastedText(text);

      if (reading.kind === 'unreadable') return { ok: false, error: reading.message };

      if (reading.kind === 'session') page.showSession(reading.session);
      else page.showUsage(reading.usage);
      await page.settled();

      return comparison(page);
    },
  }),
  defineTool({
    name: 'load_sample_session',
    title: 'Load the sample session',
    description:
      'Loads the sample Claude Code session, as the Load the sample button does, and returns what its usage costs on every model.',
    input: z.object({}),
    run: async () => {
      await page.loadSample();
      await page.settled();

      return comparison(page);
    },
  }),
  defineTool({
    name: 'start_blank',
    title: 'Start with no token counts',
    description:
      'Sets every token count to zero and removes any loaded session, as the Start blank button does. Returns the comparison the page then shows.',
    input: z.object({}),
    run: async () => {
      page.startBlank();
      await page.settled();

      return comparison(page);
    },
  }),
  defineTool({
    name: 'clear_session',
    title: 'Clear the session',
    description:
      'Removes the loaded session and puts the example token counts back. Returns the comparison the page then shows.',
    input: z.object({}),
    run: async () => {
      page.clearSession();
      await page.settled();

      return comparison(page);
    },
  }),
];
