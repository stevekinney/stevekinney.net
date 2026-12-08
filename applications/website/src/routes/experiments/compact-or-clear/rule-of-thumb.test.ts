import { describe, expect, it } from 'vitest';

import modelPricingData from '$lib/experiments/model-pricing.toml';
import { parseModelPricingCatalog } from '$lib/experiments/model-pricing-schema';

import { toSessionPricing } from './pricing';
import { PAYBACK_HORIZON, project } from './projection';
import { createScenario, toProjectionInputs } from './scenario';

// The bullets in rule-of-thumb.svelte quote figures ("under about 50K", "around thirty turns",
// "past about 200K", "a dozen turns") that sit above a table computed from these same prices. This
// fails when a price change moves the table away from the prose.
const pricing = toSessionPricing(parseModelPricingCatalog(modelPricingData));
const scenario = createScenario(pricing);

const warmPayback = (contextNow: number): number | null =>
  project(
    toProjectionInputs(
      { ...scenario, contextNow, warm: true, turns: PAYBACK_HORIZON },
      pricing.models,
    ),
  ).compactCrossover;

describe('the rule of thumb bullets', () => {
  it('takes around thirty turns for compacting to pay off at 50K', () => {
    const turns = warmPayback(50_000);

    expect(turns).not.toBeNull();
    expect(turns).toBeGreaterThanOrEqual(25);
    expect(turns).toBeLessThanOrEqual(40);
  });

  it('pays off within about a dozen turns at 200K', () => {
    const turns = warmPayback(200_000);

    expect(turns).not.toBeNull();
    expect(turns).toBeLessThanOrEqual(14);
  });
});
