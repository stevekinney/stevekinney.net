import { z } from 'zod';

import { formatCompactTokenCount as formatTokens } from '$lib/experiments/format';
import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import type { CacheAssessment, Calibration } from './calibrate';
import { parseContextReadout } from './context-readout';
import type { ContextReadout } from './context-readout';
import type { ImportedFields } from './import-state';
import { modelLabel } from './pricing';
import type { SessionPricing } from './pricing';
import { paybacks, PAYBACK_HORIZON, project } from './projection';
import { isTranscript, NO_TRANSCRIPTS_MESSAGE, readSessionFiles } from './read-session';
import { ruleOfThumbRows, turnsLabel } from './rule-of-thumb';
import { findModel, ranges, summaryNote, switchModel, toProjectionInputs } from './scenario';
import type { Scenario } from './scenario';
import { buildVerdict, cheapest, paybackSentences } from './verdict';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type CompactOrClearPage = {
  pricing: SessionPricing;
  scenario: () => Scenario;
  calibration: () => Calibration | null;
  /** The fields still showing a value from the session. */
  imported: () => ImportedFields;
  /** What the last turn's age says about the cache, or null without a session or timestamps. */
  assessment: () => CacheAssessment | null;
  /** A visitor changed a control. */
  change: (patch: Partial<Scenario>) => void;
  /** Numbers read from a pasted `/context` readout. */
  applyReadout: (readout: ContextReadout) => void;
  /** Fills the scenario in from a session, as dropping its files does. */
  applyCalibration: (calibration: Calibration) => void;
  /** "Discard import". */
  discardImport: () => void;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const roundCost = (cost: number): number => Math.round(cost * 1e6) / 1e6;

const MAX_COMPACTIONS_LISTED = 50;

const calibrationSummary = (page: CompactOrClearPage): object | null => {
  const calibration = page.calibration();
  if (!calibration) return null;

  return {
    files: calibration.files,
    sessions: calibration.sessions,
    turns: calibration.turns,
    subagentResponsesLeftOut: calibration.sidechainTurns,
    skippedLines: calibration.skippedLines,
    contextNow: calibration.contextNow,
    outputPerTurn: calibration.outputPerTurn,
    inputPerTurn: calibration.inputPerTurn,
    inputPairs: calibration.inputPairs,
    pairsAcrossCompactionLeftOut: calibration.pairsAcrossCompaction,
    latestModelId: calibration.modelId,
    pricedAs: calibration.modelMatch?.name ?? null,
    summaryPercent: calibration.summaryPercent,
    cacheLifetimeInSession: calibration.ttl,
    cacheAssessment: page.assessment()?.sentence ?? null,
    cacheSetByVisitor: page.imported().warm !== true,
    baselineEstimate: calibration.baselineEstimate,
    compactionCount: calibration.compactions.length,
    compactions: calibration.compactions
      .slice(0, MAX_COMPACTIONS_LISTED)
      .map((event) => `${event.label}.`),
    fieldsFromSession: Object.keys(page.imported()),
  };
};

/** Everything the page shows as its answer, computed with the page's own functions. */
const report = (page: CompactOrClearPage): object => {
  const scenario = page.scenario();
  const models = page.pricing.models;
  const inputs = toProjectionInputs(scenario, models);
  const projection = project(inputs);
  const payback = paybacks(inputs, projection);
  const model = findModel(models, scenario.modelId);
  const destination = switchModel(models, scenario.modelId, scenario.switchId);
  const destinationName = destination?.name ?? null;
  const sentences = paybackSentences(projection, payback, scenario.turns, destinationName);
  const finalCost = (values: number[] | null): number | null =>
    values === null ? null : roundCost(values.at(-1) ?? 0);

  return {
    verdict: describeVerdict(buildVerdict(projection, scenario.turns, destinationName)),
    cheapest: cheapest(projection),
    paybacks: [sentences.compact, sentences.switch].filter(Boolean).join(' '),
    currency: 'USD',
    costAfterTurns: {
      turns: scenario.turns,
      keep: finalCost(projection.keep),
      compact: finalCost(projection.compact),
      switch: finalCost(projection.switch),
    },
    upFrontCost: {
      compact: roundCost(projection.parts.total),
      compactSummarizing: roundCost(projection.parts.summarize),
      compactWritingSummary: roundCost(projection.parts.generate),
      compactRebuildingCache: roundCost(projection.parts.rebuild),
      switch: roundCost(projection.switchCost),
    },
    paybackTurns: { compact: payback.compact, switch: payback.switch },
    compactCannotPay: projection.compactCannotPay,
    summaryTokens: projection.summaryTokens,
    summaryNote: summaryNote(scenario.contextNow, scenario.summaryPercent),
    scenario: {
      contextNow: scenario.contextNow,
      turns: scenario.turns,
      cacheWarm: scenario.warm,
      modelId: model.id,
      model: model.name,
      switchModelId: destination?.id ?? null,
      switchModel: destinationName,
      cacheLifetime: scenario.ttl,
      summaryPercent: scenario.summaryPercent,
      inputPerTurn: scenario.inputPerTurn,
      outputPerTurn: scenario.outputPerTurn,
      baseline: scenario.baseline,
    },
    calibration: calibrationSummary(page),
    pricesUpdated: page.pricing.updated,
  };
};

const notCalibrated = {
  ok: false,
  error: 'No session is loaded. Call load_session with the contents of a .jsonl transcript first.',
} as const;

export const createWebMcpTools = (page: CompactOrClearPage): ExperimentTool[] => {
  const modelIds = page.pricing.models.map((model) => model.id) as [string, ...string[]];
  const modelIdList = modelIds.join(', ');

  return [
    defineTool({
      name: 'get_answer',
      title: 'Read the answer',
      description:
        'Returns what the page shows now: the verdict (its headline, tone, detail, and next steps: keep going, compact, or switch), what each costs after the turns ahead, the up-front cost and payback turn of compacting and switching, every input in the scenario, and the summary of the loaded session if there is one. Costs are US dollars.',
      input: z.object({}),
      readOnly: true,
      untrustedContent: true,
      run: () => report(page),
    }),
    defineTool({
      name: 'list_models',
      title: 'List the models',
      description:
        'Lists the models the page can price, with their dollars per million tokens for input, output, cache reads, and five-minute and one-hour cache writes. Use the ids with set_scenario.',
      input: z.object({}),
      readOnly: true,
      run: () => ({
        pricesUpdated: page.pricing.updated,
        currency: 'USD',
        models: page.pricing.models.map((model) => ({
          id: model.id,
          name: model.name,
          label: modelLabel(model),
          input: model.input,
          output: model.output,
          cacheRead: model.cachedInput,
          cacheWrite5m: model.cacheWrite5m,
          cacheWrite1h: model.cacheWrite1h,
        })),
      }),
    }),
    defineTool({
      name: 'get_rule_of_thumb',
      title: 'Read the rule-of-thumb table',
      description:
        'Returns the table under "The short version": for five context sizes, how many turns until compacting (cache warm or expired) or switching to the default cheaper model pays for itself, using the calculator default assumptions. It does not depend on the current scenario.',
      input: z.object({}),
      readOnly: true,
      run: () => ({
        horizonTurns: PAYBACK_HORIZON,
        rows: ruleOfThumbRows(page.pricing).map((row) => ({
          contextNow: row.contextNow,
          context: formatTokens(row.contextNow),
          compactWarm: turnsLabel(row.warm),
          compactCacheExpired: turnsLabel(row.cold),
          switchModel: turnsLabel(row.switch),
        })),
      }),
    }),
    defineTool({
      name: 'read_turn',
      title: 'Read one turn of the chart',
      description:
        'Returns the cumulative cost of keeping going, compacting now, and switching models at one turn of the chart, as its tooltip shows. Turn 0 is the up-front cost only. The turn cannot pass the turns ahead in the scenario.',
      input: z.object({
        turn: z
          .number()
          .int()
          .min(0)
          .max(ranges.turns.typedMax)
          .describe('The turn to read, from 0 up to the scenario turns ahead.'),
      }),
      readOnly: true,
      run: ({ turn }) => {
        const scenario = page.scenario();

        if (turn > scenario.turns) {
          return {
            ok: false,
            error: `The chart has ${scenario.turns} turns. Ask for a turn from 0 to ${scenario.turns}, or raise turns with set_scenario.`,
          };
        }

        const projection = project(toProjectionInputs(scenario, page.pricing.models));

        return {
          turn,
          currency: 'USD',
          keep: roundCost(projection.keep[turn]),
          compact: roundCost(projection.compact[turn]),
          switch: projection.switch ? roundCost(projection.switch[turn]) : null,
        };
      },
    }),
    defineTool({
      name: 'set_scenario',
      title: 'Change the scenario',
      description:
        'Changes any of the scenario controls, as a visitor would, and returns the new answer. A field left out keeps its value. Token counts are whole tokens, not thousands. Setting a field replaces the value that came from a loaded session.',
      input: z.object({
        contextNow: z
          .number()
          .int()
          .min(ranges.contextNow.typedMin)
          .max(ranges.contextNow.typedMax)
          .optional()
          .describe('Tokens already in the conversation, from 1,000 to 10,000,000.'),
        turns: z
          .number()
          .int()
          .min(ranges.turns.typedMin)
          .max(ranges.turns.typedMax)
          .optional()
          .describe('How many turns of work are left, from 1 to 500.'),
        cacheWarm: z
          .boolean()
          .optional()
          .describe(
            'True when your last turn was within the cache lifetime, false when it was longer ago.',
          ),
        modelId: z
          .enum(modelIds)
          .optional()
          .describe(`The model you are on now. One of: ${modelIdList}.`),
        switchModelId: z
          .enum(modelIds)
          .optional()
          .describe(
            `The model you would switch to. One of: ${modelIdList}. It must differ from the model you are on.`,
          ),
        cacheLifetime: z
          .enum(['5m', '1h'])
          .optional()
          .describe('How long a cache write lasts: 5m for five minutes or 1h for one hour.'),
        summaryPercent: z
          .number()
          .min(ranges.summaryPercent.typedMin)
          .max(ranges.summaryPercent.typedMax)
          .optional()
          .describe('The summary size as a percentage of the context, from 1 to 90.'),
        inputPerTurn: z
          .number()
          .int()
          .min(ranges.inputPerTurn.typedMin)
          .max(ranges.inputPerTurn.typedMax)
          .optional()
          .describe('New input tokens each turn adds, from 0 to 10,000,000.'),
        outputPerTurn: z
          .number()
          .int()
          .min(ranges.outputPerTurn.typedMin)
          .max(ranges.outputPerTurn.typedMax)
          .optional()
          .describe('Output tokens the model writes each turn, from 0 to 10,000,000.'),
        baseline: z
          .number()
          .int()
          .min(ranges.baseline.typedMin)
          .max(ranges.baseline.typedMax)
          .optional()
          .describe('Tokens of system prompt, tools, and project context, from 0 to 10,000,000.'),
      }),
      untrustedContent: true,
      run: async (input) => {
        const { cacheWarm, cacheLifetime, switchModelId, ...rest } = input;
        const patch: Partial<Scenario> = {};

        for (const [field, value] of Object.entries(rest)) {
          if (value !== undefined) (patch as Record<string, unknown>)[field] = value;
        }
        if (cacheWarm !== undefined) patch.warm = cacheWarm;
        if (cacheLifetime !== undefined) patch.ttl = cacheLifetime;
        if (switchModelId !== undefined) patch.switchId = switchModelId;

        if (Object.keys(patch).length === 0) {
          return {
            ok: false,
            error:
              'Nothing to change. Send at least one of contextNow, turns, cacheWarm, modelId, switchModelId, cacheLifetime, summaryPercent, inputPerTurn, outputPerTurn, or baseline.',
          };
        }

        const modelId = patch.modelId ?? page.scenario().modelId;

        if (switchModelId !== undefined && switchModelId === modelId) {
          return {
            ok: false,
            error: `switchModelId is the model you are on (${modelId}). Choose a different model to switch to, or change modelId as well.`,
          };
        }

        page.change(patch);
        await page.settled();

        return report(page);
      },
    }),
    defineTool({
      name: 'load_session',
      title: 'Calibrate from a session',
      description:
        "Reads Claude Code session transcripts given as text (the contents of their .jsonl files) and fills the scenario in with the session's real context size, turn sizes, model, cache state, and compaction size, as dropping the files on the page does. Returns the new answer and a summary of what was read. The text is read in the browser and is not uploaded.",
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
          .describe('The transcripts to read. Files not ending in .jsonl are ignored.'),
      }),
      untrustedContent: true,
      run: async ({ files }) => {
        const transcripts = files
          .filter(({ name }) => isTranscript(name))
          .map(({ name, text }) => ({ file: new File([text], name), path: name }));

        if (transcripts.length === 0) return { ok: false, error: NO_TRANSCRIPTS_MESSAGE };

        const result = await readSessionFiles(transcripts, page.pricing.models, Date.now()).catch(
          () => null,
        );

        if (!result) {
          return { ok: false, error: 'Those files couldn’t be read. Check that they are text.' };
        }
        if (!result.calibration) return { ok: false, error: result.message };

        page.applyCalibration(result.calibration);
        await page.settled();

        return {
          status: `Read ${transcripts.length === 1 ? '1 file' : `${transcripts.length} files`}.`,
          ...report(page),
        };
      },
    }),
    defineTool({
      name: 'load_context_readout',
      title: 'Use a pasted /context readout',
      description:
        'Reads the text Claude Code prints for /context and sets Context now to the tokens in the window and the baseline prefix to the system prompt, tools, memory, skills, and agents in it, as pasting it on the page does. Returns the new answer. The text is read in the browser and is not uploaded.',
      input: z.object({
        text: z.string().min(1).max(100_000).describe('Everything /context printed.'),
      }),
      untrustedContent: true,
      run: async ({ text }) => {
        const result = parseContextReadout(text);
        if (!result.ok) return { ok: false, error: result.error };

        page.applyReadout(result.readout);
        await page.settled();

        return { status: result.readout.summary, ...report(page) };
      },
    }),
    defineTool({
      name: 'use_baseline_estimate',
      title: 'Use the first turn as the baseline',
      description:
        'Sets the baseline prefix to the first turn\'s context from the loaded session, as the "Use it as the baseline" link does, and returns the new answer. It needs a session loaded with load_session.',
      input: z.object({}),
      untrustedContent: true,
      run: async () => {
        const calibration = page.calibration();
        if (!calibration) return notCalibrated;

        page.change({ baseline: calibration.baselineEstimate });
        await page.settled();

        return report(page);
      },
    }),
    defineTool({
      name: 'discard_import',
      title: 'Discard the loaded session',
      description:
        'Puts back the values the loaded session filled in, except any the visitor changed since, removes the session summary, and returns the new answer. It needs a session loaded with load_session.',
      input: z.object({}),
      run: async () => {
        if (!page.calibration()) return notCalibrated;

        page.discardImport();
        await page.settled();

        return report(page);
      },
    }),
  ];
};
