import { formatCompactTokenCount as formatTokens, formatCost } from '$lib/experiments/format';
import type { Verdict } from '$lib/experiments/verdict';

import { formatMinuteCount, formatMinutes, formatMultiplier, formatWorkerList } from './display';
import type { Evaluation } from './economics';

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

const promptEstimate = (evaluation: Evaluation): string =>
  evaluation.usesPromptEstimate
    ? ' The estimate uses one prompt in the solo session, or one per worker plus one for the coordinator to read the reports.'
    : '';

/** Describe the modeled trade without assigning a value to the reader's time. */
export const delegationVerdict = (evaluation: Evaluation, sharedTokens: number): Verdict => {
  const { workers, soloMinutes, fanMinutes, soloCost, fanCost, speedup, slower } = evaluation;

  if (workers === 1) {
    return {
      headline: 'One worker is just the solo session.',
      detail: `It takes ${formatMinutes(soloMinutes)} and costs ${formatCost(soloCost)} at uncached list prices.${promptEstimate(evaluation)}`,
      steps: ['Raise Workers to see what fanning out changes.'],
    };
  }

  if (speedup === null && !slower) {
    return {
      headline: 'There’s no work to speed up.',
      steps: ['Enter the minutes the task takes in one session.'],
    };
  }

  const savedMinutes = soloMinutes - fanMinutes;
  const extraCost = fanCost - soloCost;
  const time =
    Math.abs(savedMinutes) < 0.00001
      ? 'takes the same time'
      : `${slower ? 'adds' : 'saves'} ${formatMinutes(Math.abs(savedMinutes))}`;
  const cost =
    Math.abs(extraCost) < 0.00001
      ? 'costs the same'
      : `costs ${formatCost(Math.abs(extraCost))} ${extraCost > 0 ? 'more' : 'less'}`;
  const breakEven =
    savedMinutes > 0.00001 && extraCost > 0.00001
      ? ` Break-even is ${formatCost((extraCost * 60) / savedMinutes)} per hour saved.`
      : savedMinutes < -0.00001 && extraCost < -0.00001
        ? ` Break-even is ${formatCost((extraCost * 60) / savedMinutes)} per additional hour spent.`
        : '';
  const steps = [
    workerStep(evaluation),
    sharedContextStep(evaluation, sharedTokens),
    slower
      ? 'Cut the integration minutes per worker, or give each worker a bigger piece.'
      : ceilingStep(evaluation),
  ]
    .filter((step): step is string => step !== null)
    .slice(0, MAXIMUM_STEPS);

  return {
    headline: `Fanning out ${time} and ${cost}.`,
    detail: `${timeDetail(evaluation)} ${costDetail(evaluation)}${breakEven}${promptEstimate(evaluation)}`,
    steps: steps.length
      ? steps
      : ['Check the serial share and integration minutes against your own task.'],
  };
};
