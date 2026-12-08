import { formatCompactTokenCount, formatCost } from '$lib/experiments/format';
import { findModelPricing } from '$lib/experiments/model-pricing';
import type { ModelPricing } from '$lib/experiments/model-pricing';
import type { Verdict } from '$lib/experiments/verdict';

import { calculateModelCost, mayNeedLongPromptRates } from './calculate-cost';
import type { SessionUsage } from './session-usage';
import { tokenUsageEquals, totalTokens } from './token-usage';
import type { TokenUsage } from './token-usage';

export type CostVerdictInput = {
  models: readonly ModelPricing[];
  usage: TokenUsage;
  session: SessionUsage | null;
};

/** How much cheaper the cheapest model has to be before the answer says it is worth a look. */
const WORTH_A_LOOK = 0.25;

export const modelDisplayName = (model: ModelPricing): string =>
  model.variant ? `${model.name} ${model.variant}` : model.name;

/** A price tier that only covers prompts up to some size doesn't fit a session that sent larger ones. */
const fitsPrompt = (model: ModelPricing, largestPrompt: number | null): boolean =>
  largestPrompt === null ||
  model.maximumPromptTokens === undefined ||
  largestPrompt <= model.maximumPromptTokens;

/** A model with no price at all, such as a free tier, would win every comparison and say nothing. */
const isFree = (model: ModelPricing): boolean =>
  model.input === 0 && model.cachedInput === 0 && model.output === 0;

const plural = (count: number, singular: string, pluralForm: string): string =>
  count === 1 ? singular : pluralForm;

/** Names in a sentence: "A", "A and B", or "A, B and C". */
const listNames = (names: string[]): string =>
  names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * The page's answer in words: which model is cheapest for these token counts, and, for a loaded
 * session whose counts are still in the form, how that compares with what it cost as run.
 */
export const buildCostVerdict = ({ models, usage, session }: CostVerdictInput): Verdict => {
  if (totalTokens(usage) === 0) {
    return {
      headline: 'Enter token counts to see which model is cheapest.',
      steps: [
        'Type counts such as 250k or 1.5M, drop in a session, or paste usage from an API response.',
      ],
    };
  }

  const matched = session !== null && tokenUsageEquals(usage, session.total) ? session : null;
  const largestPrompt = matched?.largestPrompt ?? null;
  const rows = models.map((model) => ({
    model,
    cost: calculateModelCost(usage, model, matched?.models),
  }));
  const fitting = rows.filter((row) => fitsPrompt(row.model, largestPrompt));
  const leftOut = rows.length - fitting.length;

  const freeRows = fitting.filter((row) => isFree(row.model));
  const paidRows = fitting.filter((row) => !isFree(row.model));
  const cheapest = (paidRows.length > 0 ? paidRows : fitting).reduce<(typeof rows)[number] | null>(
    (best, row) => (best === null || row.cost < best.cost ? row : best),
    null,
  );
  const dearest = fitting.reduce<(typeof rows)[number] | null>(
    (best, row) => (best === null || row.cost > best.cost ? row : best),
    null,
  );

  if (cheapest === null || dearest === null) {
    return {
      headline: 'No model in the list covers prompts this large.',
      tone: 'problem',
      steps: ['Check the largest prompt in the session against each model’s context limit.'],
    };
  }

  const cheapestName = modelDisplayName(cheapest.model);
  const subject = matched ? 'this session' : 'these token counts';
  const steps: string[] = [];
  const details: string[] = [];
  let tone: Verdict['tone'];

  // Models that show the same cost in the table tie, so the sentence names all of them.
  const dearestNames = fitting
    .filter((row) => formatCost(row.cost) === formatCost(dearest.cost))
    .map((row) => modelDisplayName(row.model));

  details.push(
    fitting.length === 1
      ? 'It is the only model that fits.'
      : dearestNames.length === 1
        ? `The most expensive is ${dearestNames[0]}, at ${formatCost(dearest.cost)}.`
        : `The most expensive are ${listNames(dearestNames)}, at ${formatCost(dearest.cost)} each.`,
  );

  // A free model is still the table's first row, so this says why the answer names another one.
  if (paidRows.length > 0 && freeRows.length > 0) {
    details.push(
      `${listNames(freeRows.map((row) => modelDisplayName(row.model)))} ${plural(freeRows.length, 'costs', 'cost')} nothing, so the answer names the cheapest model you pay for.`,
    );
  }

  if (matched) {
    const priced = matched.models.flatMap((entry) => {
      const pricing = findModelPricing(entry.model, [...models]);

      return pricing ? [{ ...entry, cost: calculateModelCost(entry.usage, pricing, [entry]) }] : [];
    });
    const unpriced = matched.models
      .map((entry) => entry.model)
      .filter((name) => !priced.some((entry) => entry.model === name));
    const asRun = priced.reduce((sum, entry) => sum + entry.cost, 0);
    if (unpriced.length > 0) tone = 'caution';

    if (priced.length > 0 && asRun > 0) {
      // Price only the tokens that were priced as run, so both sides cover the same usage.
      const cheapestOnPriced = priced.reduce(
        (sum, entry) => sum + calculateModelCost(entry.usage, cheapest.model, [entry]),
        0,
      );
      const saving = (asRun - cheapestOnPriced) / asRun;
      const percent = Math.round(saving * 100);
      const scope = unpriced.length > 0 ? 'on the priced models it used' : 'on the models it used';

      details.push(`At API prices the session cost ${formatCost(asRun)} ${scope}.`);

      if (saving >= WORTH_A_LOOK) {
        steps.push(
          `Try ${cheapestName} on a small task before switching. Pricing the same tokens there is ${percent}% less than the cost as run, and other models tokenize and answer differently.`,
        );
      } else if (percent > 0) {
        tone ??= 'good';
        steps.push(
          `Switching would save about ${percent}%, so keep the models you already use unless you have another reason to move.`,
        );
      } else {
        tone ??= 'good';
        steps.push('The models this session used are already the cheapest that fit.');
      }
    }

    if (unpriced.length > 0) {
      steps.push(
        `${unpriced.join(', ')} ${plural(unpriced.length, 'isn’t', 'aren’t')} in the price list, so the cost as run leaves ${plural(unpriced.length, 'it', 'them')} out.`,
      );
    }

    if (matched.models.length > 1) {
      steps.push(
        'This session used several models. The table prices all of its tokens on each one, so it can’t say what swapping only one of them would cost.',
      );
    }
  } else {
    if (models.some((model) => mayNeedLongPromptRates(usage, model))) {
      details.push('The comparison uses short-prompt rates where pricing depends on request size.');
    }
    steps.push('Drop in a Claude Code or Codex session to price real usage instead of an example.');
  }

  if (leftOut > 0 && largestPrompt !== null) {
    steps.push(
      `${leftOut} ${plural(leftOut, 'model was', 'models were')} left out because the session sent a prompt of ${formatCompactTokenCount(largestPrompt)} tokens, which is larger than ${plural(leftOut, 'its', 'their')} price covers.`,
    );
  }

  // "That fits" means something only when a model was left out for being too small.
  const cheapestOf =
    !matched && models.some((model) => mayNeedLongPromptRates(usage, model))
      ? 'the cheapest at the rates shown'
      : leftOut > 0
        ? 'the cheapest model that fits'
        : 'the cheapest model';

  return {
    headline: `${cheapestName} is ${cheapestOf}, at ${formatCost(cheapest.cost)} for ${subject}.`,
    tone,
    detail: details.join(' '),
    steps,
  };
};
