import { formatCost } from '$lib/experiments/format';
import type { Verdict } from '$lib/experiments/verdict';

import { PAYBACK_HORIZON } from './projection';
import type { Projection, StrategyId } from './projection';

const TIE_TOLERANCE = 1e-9;

const turnWord = (count: number): string => (count === 1 ? 'request' : 'requests');

/** The cheapest strategy after the last turn. A tie goes to doing less. */
export const cheapest = (projection: Projection): StrategyId => {
  const order: StrategyId[] = ['keep', 'compact', 'switch'];
  let best: StrategyId = 'keep';
  let bestCost = Infinity;

  for (const strategy of order) {
    const total = projection[strategy]?.at(-1);
    if (total !== undefined && total < bestCost - TIE_TOLERANCE) {
      best = strategy;
      bestCost = total;
    }
  }

  return best;
};

/** The answer in one sentence: which strategy is cheapest over the turns ahead, and by how much. */
export const verdictSentence = (
  projection: Projection,
  turns: number,
  switchName: string | null,
): string => {
  const phrases: Record<StrategyId, string> = {
    keep: 'keep going',
    compact: 'compact now',
    switch: `switch to ${switchName ?? 'the other model'}`,
  };
  const best = cheapest(projection);
  const others = (['keep', 'compact', 'switch'] as const).flatMap((strategy) => {
    const total = projection[strategy]?.at(-1);

    return strategy === best || total === undefined
      ? []
      : [`${formatCost(total)} to ${phrases[strategy]}`];
  });

  return `Over the next ${turns} ${turnWord(turns)}, ${phrases[best]}: it comes to ${formatCost(
    projection[best]?.at(-1) ?? 0,
  )}, against ${others.join(' and ')}.`;
};

/** `pays for itself after 6 turns`, with a note when that's past the turns ahead. */
export const paybackPhrase = (payback: number | null, turns: number, horizon: number): string => {
  if (payback === null) return `doesn’t pay for itself within ${horizon} requests`;
  if (payback === 0) return 'is cheaper from the start';

  const after = `pays for itself after ${payback} ${turnWord(payback)}`;

  return payback > turns ? `${after}, more than the ${turns} you have left` : after;
};

/** The two sentences under the verdict: what compacting and switching cost up front, and when each pays back. */
export const paybackSentences = (
  projection: Projection,
  payback: { compact: number | null; switch: number | null },
  turns: number,
  switchName: string | null,
): { compact: string; switch: string | null } => {
  const horizon = Math.max(turns, PAYBACK_HORIZON);

  return {
    compact: projection.compactCannotPay
      ? 'Compacting can’t pay: the summary plus the baseline is no smaller than your context.'
      : `Compacting costs ${formatCost(projection.parts.total)} up front and ${paybackPhrase(
          payback.compact,
          turns,
          horizon,
        )}.`,
    switch:
      switchName === null
        ? null
        : `Switching to ${switchName} costs ${formatCost(projection.switchCost)} up front and ${paybackPhrase(
            payback.switch,
            turns,
            horizon,
          )}.`,
  };
};

/** A margin this small, in dollars or as a share of the runner-up, is a close call. */
export const CLOSE_CALL_DOLLARS = 0.25;
export const CLOSE_CALL_SHARE = 0.05;

/** The cheapest total among the strategies that did not win, or null with nothing to compare. */
export const runnerUpTotal = (projection: Projection, best: StrategyId): number | null => {
  const totals = (['keep', 'compact', 'switch'] as const).flatMap((strategy) => {
    const total = projection[strategy]?.at(-1);

    return strategy === best || total === undefined ? [] : [total];
  });

  return totals.length === 0 ? null : Math.min(...totals);
};

/** Whether the winner beats the next best by too little to matter. */
export const isCloseCall = (projection: Projection, best: StrategyId): boolean => {
  const second = runnerUpTotal(projection, best);
  const winning = projection[best]?.at(-1);
  if (second === null || winning === undefined) return false;

  const margin = second - winning;

  return margin <= CLOSE_CALL_DOLLARS || margin <= second * CLOSE_CALL_SHARE;
};

/**
 * The answer and what to do about it, in plain words: the cheapest move, the three totals, and the
 * command to run. It prices tokens only, so the steps say what it leaves out.
 */
export const buildVerdict = (
  projection: Projection,
  turns: number,
  switchName: string | null,
): Verdict => {
  const best = cheapest(projection);
  const closeCall = isCloseCall(projection, best);
  const target = switchName ?? 'the other model';

  const headlines: Record<StrategyId, string> = {
    keep: 'Keep going.',
    compact: 'Compact now.',
    switch: `Switch to ${target}.`,
  };
  const auto = projection.automaticCompactions?.keep ?? 0;
  const automatic =
    auto > 0
      ? ` Keeping going includes ${auto} automatic ${auto === 1 ? 'compaction' : 'compactions'}.`
      : '';
  const actions: Record<StrategyId, string[]> = {
    keep: ['No action needed. Keep working in this session.'],
    compact: [
      'Run `/compact`, with a line on what to keep, such as `/compact keep the open task and the files it touches`.',
      'A summary loses detail that this price can’t show, so read it before you rely on it.',
    ],
    switch: [
      `Run \`/model\` and choose ${target}.`,
      'The first request after the switch pays to write the cache again at the new price. That cost is already counted.',
    ],
  };

  return {
    headline: closeCall
      ? `${headlines[best].replace(/\.$/, '')}, but it is a close call.`
      : headlines[best],
    detail: verdictSentence(projection, turns, switchName) + automatic,
    steps: closeCall
      ? [
          'The options cost about the same, so choose on other grounds, such as how much of the old conversation you still need.',
          ...actions[best],
        ]
      : actions[best],
  };
};
