import type { ModelPricing, PricingRates } from '$lib/experiments/model-pricing';
import type { ModelSessionUsage } from './session-usage';
import { totalInputTokens } from './token-usage';
import type { TokenUsage } from './token-usage';

const TOKENS_PER_PRICE_UNIT = 1_000_000;

/**
 * Prices token usage against one model's rates, in US dollars. Cache writes
 * use the model's cache-write prices when it has them and the plain input
 * price when it doesn't, which matches providers that cache automatically
 * without a write premium.
 *
 * The parts are added before dividing by a million. Dividing each part first
 * compounds floating-point error, enough to show an exact half cent such as
 * $0.335 as $0.33.
 */
const tokenPrice = (usage: TokenUsage, rates: PricingRates): number =>
  usage.uncachedInput * rates.input +
  usage.cacheRead * rates.cachedInput +
  usage.cacheWrite5m * (rates.cacheWrite5m ?? rates.input) +
  usage.cacheWrite1h * (rates.cacheWrite1h ?? rates.input) +
  usage.output * rates.output;

export const calculateCost = (usage: TokenUsage, rates: PricingRates): number =>
  tokenPrice(usage, rates) / TOKENS_PER_PRICE_UNIT;

/** Apply the tier to each request. With aggregate counts, show the short-prompt estimate. */
export const calculateModelCost = (
  usage: TokenUsage,
  model: ModelPricing,
  entries?: readonly ModelSessionUsage[],
): number => {
  const tier = model.longPrompt;
  if (!tier || !entries) return calculateCost(usage, model);

  let price = 0;
  for (const entry of entries) {
    if (entry.usageByPromptSize && entry.largestPrompt > tier.above) {
      for (const [size, tokens] of entry.usageByPromptSize) {
        price += tokenPrice(tokens, size > tier.above ? tier : model);
      }
    } else {
      price += tokenPrice(entry.usage, entry.largestPrompt > tier.above ? tier : model);
    }
  }

  return price / TOKENS_PER_PRICE_UNIT;
};

export const mayNeedLongPromptRates = (usage: TokenUsage, model: ModelPricing): boolean =>
  model.longPrompt !== undefined && totalInputTokens(usage) > model.longPrompt.above;
