import type { Verdict } from '$lib/experiments/verdict';

import { describeComparison } from './compare';
import type { Comparison } from './compare';

/**
 * The comparison as the shared verdict panel shows it: the plain answer first, then what to do
 * about it. The page and the WebMCP tools both read it, so they use the same words.
 */
export const answerFor = (comparison: Comparison): Verdict => {
  const { test, kind } = comparison;
  const text = describeComparison(comparison);

  if (test.degenerate) {
    return {
      headline: 'Can’t tell yet whether B is faster.',
      tone: 'caution',
      detail: text.body,
      steps: ['Time more tasks, or use timings that aren’t rounded.'],
    };
  }

  if (kind === 'distinguishable') {
    const faster = test.lower > 0;

    return {
      // The sentence after "Distinguishable." is the answer itself.
      headline: text.body.split('. ')[0] + '.',
      tone: faster ? 'good' : 'caution',
      detail:
        'The 95% interval leaves out zero, so the gap is bigger than the noise in your timings.',
      steps: faster
        ? [
            'Keep timing to an accepted result, not a first draft, so the gain holds up after rework.',
          ]
        : ['If B was meant to save time, look at what made those tasks slower.'],
    };
  }

  return {
    headline: 'Can’t tell yet whether B is faster.',
    tone: 'caution',
    detail: text.body,
    steps: [
      text.plan ?? 'Time more tasks.',
      ...(comparison.paired
        ? []
        : ['If you can, time each task both ways: it cuts the noise from task size.']),
    ],
  };
};
