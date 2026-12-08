import { PAYBACK_HORIZON, project } from './projection';
import type { SessionPricing } from './pricing';
import { createScenario, toProjectionInputs } from './scenario';

/** The context sizes the rule-of-thumb table shows. */
const RULE_OF_THUMB_CONTEXTS = [50_000, 100_000, 200_000, 400_000, 800_000];

type RuleOfThumbRow = {
  contextNow: number;
  /** Turns until compacting pays for itself with a warm cache, or null within the horizon. */
  warm: number | null;
  /** The same with the cache expired. */
  cold: number | null;
  /** Turns until switching to the default destination pays for itself. */
  switch: number | null;
};

/** The table under "The short version", computed with the calculator's default scenario. */
export const ruleOfThumbRows = (pricing: SessionPricing): RuleOfThumbRow[] => {
  const scenario = createScenario(pricing);
  const payback = (contextNow: number, warm: boolean) =>
    project(
      toProjectionInputs({ ...scenario, contextNow, warm, turns: PAYBACK_HORIZON }, pricing.models),
    );

  return RULE_OF_THUMB_CONTEXTS.map((contextNow) => {
    const warm = payback(contextNow, true);

    return {
      contextNow,
      warm: warm.compactCrossover,
      cold: payback(contextNow, false).compactCrossover,
      switch: warm.switchCrossover,
    };
  });
};

/** How a cell reads: `Right away`, `11 turns`, or `Not within 200`. */
export const turnsLabel = (turns: number | null): string =>
  turns === null ? `Not within ${PAYBACK_HORIZON}` : turns <= 1 ? 'Right away' : `${turns} turns`;
