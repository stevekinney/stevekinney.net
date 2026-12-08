import { formatCompactTokenCount as formatTokens, formatCost } from '$lib/experiments/format';
import type { Verdict } from '$lib/experiments/verdict';

import { formatMinuteCount, formatMinutes, formatMultiplier, formatWorkerList } from './display';
import type { Evaluation } from './economics';

/** Less than this speedup is not worth the extra moving parts, whatever it costs. */
export const MINIMUM_WORTHWHILE_SPEEDUP = 1.25;

/** Share of the extra input tokens that has to be shared context before it is named as the cause. */
const SHARED_CONTEXT_SHARE = 0.5;

/** The cost multiplier above which the shared context is worth naming. */
const NOTICEABLE_COST_MULTIPLIER = 1.25;

const MAXIMUM_STEPS = 3;

const costDetail = (evaluation: Evaluation): string =>
  `${formatCost(evaluation.fanCost)} (${formatTokens(evaluation.fan.total)} tokens) fanned out against ${formatCost(evaluation.soloCost)} (${formatTokens(evaluation.solo.total)}) in one session, at uncached list prices.`;

const timeDetail = (evaluation: Evaluation): string =>
  `With ${evaluation.workers} workers, ${formatMinutes(evaluation.fanMinutes)} instead of ${formatMinuteCount(evaluation.soloMinutes)}.`;

/** The worker-count advice, or null when the chosen count is already as fast as any. */
const workerStep = (evaluation: Evaluation): string | null => {
  const { best, workers } = evaluation;
  if (best.tied.includes(workers)) return null;

  if (best.workers === 1) {
    return 'Keep it in one session: no worker count beats the solo time at these settings.';
  }

  return `Use ${formatWorkerList(best.tied)} workers instead. That finishes in ${formatMinutes(best.minutes)}, and more workers only add integration time.`;
};

const sharedContextStep = (evaluation: Evaluation, sharedTokens: number): string | null => {
  const extraInput = evaluation.fan.input - evaluation.solo.input;
  const sharedExtra = (evaluation.workers - 1) * sharedTokens;
  const { costMultiplier } = evaluation;

  if (
    extraInput <= 0 ||
    costMultiplier === null ||
    costMultiplier < NOTICEABLE_COST_MULTIPLIER ||
    sharedExtra / extraInput < SHARED_CONTEXT_SHARE
  ) {
    return null;
  }

  return `Most of the extra tokens are the ${formatTokens(sharedTokens)} of shared context, read ${evaluation.workers} times. Trim it, or give each worker only the files it needs.`;
};

const ceilingStep = (evaluation: Evaluation): string | null => {
  const { ceiling, speedup } = evaluation;
  if (ceiling === null || speedup === null || speedup < ceiling * 0.75) return null;

  return `You are close to the ${formatMultiplier(ceiling)} ceiling the serial share sets, so shrinking the serial part helps more than adding workers.`;
};

/**
 * The plain answer for the scenario on the page: whether fanning out is worth it, in one
 * sentence, and what to change. It is worth it when the speedup is at least the cost multiplier
 * and at least 1.25×; the page says so in the sentence rather than leaving the reader to compare.
 */
export const delegationVerdict = (evaluation: Evaluation, sharedTokens: number): Verdict => {
  const { workers, speedup, costMultiplier, slower } = evaluation;

  if (workers === 1) {
    return {
      headline: 'One worker is just the solo session.',
      detail: `It takes ${formatMinutes(evaluation.soloMinutes)} and costs ${formatCost(evaluation.soloCost)} at uncached list prices.`,
      steps: ['Raise Workers to see what fanning out changes.'],
    };
  }

  if (speedup === null && !slower) {
    return {
      headline: 'There’s no work to speed up.',
      steps: ['Enter the minutes the task takes in one session.'],
    };
  }

  if (slower) {
    return {
      headline: 'Fanning out is slower than doing it in one session.',
      detail: `${timeDetail(evaluation)} ${costDetail(evaluation)}`,
      steps: [
        workerStep(evaluation),
        'Cut the integration minutes per worker, or give each worker a bigger piece.',
      ].filter((step): step is string => step !== null),
    };
  }

  const faster = speedup ?? 1;
  const worthIt =
    faster >= MINIMUM_WORTHWHILE_SPEEDUP && (costMultiplier === null || faster >= costMultiplier);
  const priced =
    costMultiplier === null
      ? `${formatMultiplier(faster)} faster`
      : `${formatMultiplier(faster)} faster for ${formatMultiplier(costMultiplier)} the cost`;
  const steps = [
    workerStep(evaluation),
    sharedContextStep(evaluation, sharedTokens),
    ceilingStep(evaluation),
  ]
    .filter((step): step is string => step !== null)
    .slice(0, MAXIMUM_STEPS);

  if (worthIt) {
    return {
      headline: `Worth fanning out: ${priced}.`,
      detail: `${timeDetail(evaluation)} ${costDetail(evaluation)}`,
      steps:
        steps.length > 0
          ? steps
          : ['Check the serial share and integration minutes against your own task.'],
    };
  }

  return {
    headline:
      faster < MINIMUM_WORTHWHILE_SPEEDUP
        ? `Barely faster: ${priced}.`
        : `Faster, but not worth the cost: ${priced}.`,
    detail: `${timeDetail(evaluation)} ${costDetail(evaluation)}`,
    steps:
      steps.length > 0
        ? steps
        : ['Fewer workers or a smaller shared context would bring the cost down.'],
  };
};
