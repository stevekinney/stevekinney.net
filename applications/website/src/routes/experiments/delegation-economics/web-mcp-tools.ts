import { z } from 'zod';

import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { delegationVerdict } from './delegation-verdict';
import { answerDetail, answerText } from './display';
import { evaluate, speedupCurve } from './economics';
import { parseFieldText } from './field-parsing';
import { findPreset, presets } from './presets';
import type { PresetId } from './presets';
import type { WorkerModel } from './pricing';
import { handoffSummary, schedule, SLOW_FIRST_SLOW_LAST } from './pipelining';
import type { Handoff } from './pipelining';
import { ranges, scenarioModels, toInputs } from './scenario';
import type { NumericField, Scenario } from './scenario';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type DelegationEconomicsPage = {
  models: readonly WorkerModel[];
  /** The date the prices were last checked, as `YYYY-MM-DD`. */
  pricesUpdated: string;
  scenario: () => Scenario;
  /** The preset the visitor last chose, until they change an input. */
  presetId: () => PresetId | null;
  /** How the handoff diagram runs items between stages. */
  handoff: () => Handoff;
  /** Changes inputs the way editing a field does, which clears the chosen preset. */
  change: (patch: Partial<Scenario>) => void;
  selectPreset: (id: PresetId) => void;
  /** Resets every input to the sample scenario, as "Load the sample" does. */
  loadSample: () => void;
  setHandoff: (handoff: Handoff) => void;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const numericFields = Object.keys(ranges) as NumericField[];

const round = (value: number): number => Math.round(value * 1e4) / 1e4;

const roundOrNull = (value: number | null): number | null => (value === null ? null : round(value));

const answer = (page: DelegationEconomicsPage): object => {
  const scenario = page.scenario();
  const { worker, solo } = scenarioModels(scenario, page.models);
  const evaluation = evaluate(toInputs(scenario, worker, solo));
  const handoff = page.handoff();
  const result = schedule(SLOW_FIRST_SLOW_LAST, handoff);

  return {
    inputs: scenario,
    preset: page.presetId(),
    model: worker,
    soloModel: solo,
    pricesUpdated: page.pricesUpdated,
    verdict: describeVerdict(delegationVerdict(evaluation, scenario.sharedTokens)),
    answer: {
      headline: answerText(evaluation),
      detail: answerDetail(evaluation, scenario.sharedTokens),
      workers: evaluation.workers,
      soloMinutes: round(evaluation.soloMinutes),
      fanMinutes: round(evaluation.fanMinutes),
      speedup: roundOrNull(evaluation.speedup),
      ceiling: roundOrNull(evaluation.ceiling),
      slower: evaluation.slower,
      fastestWorkers: evaluation.best.workers,
      tiedFastestWorkers: evaluation.best.tied,
      fastestMinutes: round(evaluation.best.minutes),
      soloTokens: evaluation.solo,
      fanTokens: evaluation.fan,
      tokenMultiplier: roundOrNull(evaluation.tokenMultiplier),
      soloCostUsd: round(evaluation.soloCost),
      fanCostUsd: round(evaluation.fanCost),
      costMultiplier: roundOrNull(evaluation.costMultiplier),
    },
    handoff: {
      style: handoff,
      minutes: result.makespan,
      summary: handoffSummary(handoff, result),
    },
  };
};

const rangeOf = (field: NumericField): string => {
  const { typedMin, typedMax } = ranges[field];

  return `from ${typedMin} to ${typedMax}`;
};

const numberField = (field: NumericField, description: string): z.ZodOptional<z.ZodNumber> => {
  const { typedMin, typedMax } = ranges[field];
  const base = z.number().min(typedMin).max(typedMax);

  return (field === 'workers' ? base.int() : base)
    .optional()
    .describe(`${description} Allowed ${rangeOf(field)}. Left out keeps the current value.`);
};

export const createWebMcpTools = (page: DelegationEconomicsPage): ExperimentTool[] => {
  const modelIds = page.models.map((model) => model.id);
  const presetIds = presets.map((preset) => preset.id);

  return [
    defineTool({
      name: 'get_scenario',
      title: 'Read the scenario and answer',
      description:
        'Returns every input the page is using, the worker and solo models and their prices, the verdict in plain words with what to do next, the numbers the page shows (speedup, wall-clock minutes, tokens, dollars, the fastest worker count, and the ceiling no number of workers can beat), the handoff diagram result, and the speedup curve for 1 to 32 workers.',
      input: z.object({}),
      readOnly: true,
      run: () => {
        const scenario = page.scenario();
        const { worker, solo } = scenarioModels(scenario, page.models);
        return {
          ...answer(page),
          curve: speedupCurve(toInputs(scenario, worker, solo)).map((point) => ({
            workers: point.workers,
            idealSpeedup: round(point.ideal),
            speedup: roundOrNull(point.speedup),
            minutes: round(point.minutes),
            tokens: point.tokens,
            costUsd: round(point.cost),
          })),
          availableModels: page.models.map(({ id, name, input, output }) => ({
            id,
            name,
            input,
            output,
          })),
          presets: presets.map(({ id, name, setup }) => ({ id, name, setup })),
        };
      },
    }),
    defineTool({
      name: 'set_inputs',
      title: 'Set the scenario inputs',
      description:
        'Sets any of the scenario inputs by number, as dragging a slider or choosing a worker count on the chart does, and returns the answer the page then shows. Inputs left out keep their values. Changing an input clears the chosen preset.',
      input: z.object({
        soloMinutes: numberField('soloMinutes', 'Minutes the task takes in one session.'),
        serialFraction: numberField(
          'serialFraction',
          'The share of the work that cannot run in parallel, as a fraction (0.4 means 40%).',
        ),
        workers: numberField(
          'workers',
          'How many workers, as a whole number. 1 is the solo session.',
        ),
        integrationMinutes: numberField(
          'integrationMinutes',
          'Minutes the coordinator spends reading and reconciling each worker report.',
        ),
        sharedTokens: numberField(
          'sharedTokens',
          'Tokens of shared context every worker reads for itself.',
        ),
        spawnTokens: numberField(
          'spawnTokens',
          'Tokens each worker costs before it does any work (system prompt and tools).',
        ),
        uniqueTokens: numberField(
          'uniqueTokens',
          'Tokens of input unique to the work, split evenly across workers.',
        ),
        outputTokens: numberField(
          'outputTokens',
          'Total task output tokens, shared across workers.',
        ),
        reportTokens: numberField(
          'reportTokens',
          'Tokens in the report each worker returns, which the coordinator reads.',
        ),
        modelId: z
          .enum(modelIds as [string, ...string[]])
          .optional()
          .describe('The model used by each worker.'),
        soloModelId: z
          .enum(modelIds as [string, ...string[]])
          .nullable()
          .optional()
          .describe('The solo and coordinator model. Null uses the worker model.'),
      }),
      run: async (input) => {
        const patch: Partial<Scenario> = {};

        for (const field of numericFields) {
          const value = input[field];
          if (value !== undefined) patch[field] = value as never;
        }
        if (input.modelId !== undefined) patch.modelId = input.modelId;
        if (input.soloModelId !== undefined) patch.soloModelId = input.soloModelId ?? undefined;

        if (Object.keys(patch).length === 0) {
          return { ok: false, error: 'Send at least one input to change.' };
        }

        page.change(patch);
        await page.settled();

        return answer(page);
      },
    }),
    defineTool({
      name: 'enter_field_text',
      title: 'Type into an input box',
      description:
        'Enters text into one input box exactly as a visitor typing would, using the page’s own parsing: token counts accept 50k, 1.5M, or 300,000; the serial share accepts 40%, 40, or 0.4; minutes accept 3 or 3 min. Values outside a box’s limits are held to them. Returns the answer, or an error when the box would reject the text and nothing changes.',
      input: z.object({
        field: z
          .enum(numericFields as [NumericField, ...NumericField[]])
          .describe('Which input box to type into.'),
        text: z.string().max(100).describe('The text to type, such as 50k, 40%, or 3 min.'),
      }),
      run: async ({ field, text }) => {
        const value = parseFieldText(field, text);

        if (value === null) {
          return {
            ok: false,
            error: `"${text}" is not a number the ${field} box accepts. Try a plain number such as 4, or 50k for token counts, or 40% for the serial share.`,
          };
        }

        page.change({ [field]: value });
        await page.settled();

        return answer(page);
      },
    }),
    defineTool({
      name: 'choose_preset',
      title: 'Load a preset task',
      description:
        'Loads a preset task, as clicking its button does: everything returns to the defaults except the selected models, then the preset changes are applied. Returns the answer the page then shows.',
      input: z.object({
        preset: z
          .enum(presetIds as [PresetId, ...PresetId[]])
          .describe(
            'four-reviewers is four workers over a large shared context; ten-files is five workers over mostly independent work.',
          ),
      }),
      run: async ({ preset }) => {
        if (!findPreset(preset)) return { ok: false, error: `No preset named ${preset}.` };

        page.selectPreset(preset);
        await page.settled();

        return answer(page);
      },
    }),
    defineTool({
      name: 'load_sample',
      title: 'Load the sample scenario',
      description:
        'Resets the scenario to the sample, the handoff choice to waiting for every item, and clears the chosen preset, as the Load the sample button does. The selected models are kept. Returns the answer the page then shows.',
      input: z.object({}),
      run: async () => {
        page.loadSample();
        await page.settled();

        return answer(page);
      },
    }),
    defineTool({
      name: 'set_handoff',
      title: 'Choose how items move between stages',
      description:
        'Switches the handoff diagram between waiting for every item to finish a stage and passing each item along as soon as it is done, as its toggle does. Returns the minutes it finishes in and the page explanation, with the rest of the answer.',
      input: z.object({
        style: z
          .enum(['barrier', 'pipeline'])
          .describe('barrier waits for every item; pipeline passes each item along.'),
      }),
      run: async ({ style }) => {
        page.setHandoff(style);
        await page.settled();

        return answer(page);
      },
    }),
  ];
};
