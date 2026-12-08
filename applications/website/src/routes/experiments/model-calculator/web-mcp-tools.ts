import { z } from 'zod';

import { blendedPrice, findModelPricing } from '$lib/experiments/model-pricing';
import type { ModelPricing } from '$lib/experiments/model-pricing';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { calculateCost } from './calculate-cost';
import { readSessionFiles } from './session-files';
import type { SessionUsage } from './session-usage';
import type { TokenUsage } from './token-usage';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type ModelCalculatorPage = {
  models: readonly ModelPricing[];
  /** The date the prices were last updated, as `YYYY-MM-DD`. */
  pricesUpdated: string;
  usage: () => TokenUsage;
  session: () => SessionUsage | null;
  /** Replaces the token counts in the form. */
  setUsage: (usage: TokenUsage) => void;
  /** Shows a session's usage and fills the form with its totals, as dropping its files does. */
  showSession: (session: SessionUsage) => void;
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
      'Returns the token counts the page is pricing, what they cost in US dollars on every model in the catalog (cheapest first), and a summary of the loaded session if there is one.',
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
