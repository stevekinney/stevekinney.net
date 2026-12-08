import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import rawCatalog from './model-pricing.toml';
import { parseModelPricingCatalog } from './model-pricing-schema';
import { blendedPrice, findModelPricing, normalizeModelIdentifier } from './model-pricing';
import type { ModelPricing, PricingRates } from './model-pricing';

const modelPricing = (id: string, identifiers: string[]): ModelPricing => ({
  id,
  name: id,
  provider: 'Anthropic',
  input: 1,
  cachedInput: 0.1,
  output: 5,
  identifiers,
});

const models = [
  modelPricing('opus', ['claude-opus-5-5']),
  modelPricing('haiku', ['claude-haiku-4-5']),
];

describe('normalizeModelIdentifier', () => {
  it('drops snapshot dates and the one-million-token context suffix', () => {
    expect(normalizeModelIdentifier('claude-haiku-4-5-20251001')).toBe('claude-haiku-4-5');
    expect(normalizeModelIdentifier('claude-opus-5-5[1m]')).toBe('claude-opus-5-5');
    expect(normalizeModelIdentifier(' GPT-6-Astra ')).toBe('gpt-6-astra');
  });

  it('keeps version numbers that are not dates', () => {
    expect(normalizeModelIdentifier('gpt-6.1-sol')).toBe('gpt-6.1-sol');
    expect(normalizeModelIdentifier('claude-opus-5-5')).toBe('claude-opus-5-5');
  });
});

describe('findModelPricing', () => {
  it('matches a dated snapshot to its undated identifier', () => {
    expect(findModelPricing('claude-haiku-4-5-20251001', models)?.id).toBe('haiku');
  });

  it('does not match an older model whose ID is a prefix of a listed one', () => {
    expect(findModelPricing('claude-opus-5', models)).toBeUndefined();
  });

  it('returns undefined for a model the catalog does not list', () => {
    expect(findModelPricing('gpt-4o', models)).toBeUndefined();
  });
});

describe('blendedPrice', () => {
  it('adds one million input tokens to one million output tokens', () => {
    expect(blendedPrice({ input: 1.65, cachedInput: 0.206, output: 4.951 })).toBeCloseTo(6.601);
  });
});

// Catch a stale, missing, or mislabeled row in the course's price table.
// Review on 2027-03-07 alongside the other experiment-wide checks.
it('keeps the caching and cost lesson’s price table in sync with the catalog', () => {
  const lesson = readFileSync(
    new URL(
      '../../../../../courses/agentic-engineering-playbook/caching-and-cost.md',
      import.meta.url,
    ),
    'utf8',
  );
  const section = lesson.split('## Model costs')[1]?.split('### Choosing the right model')[0];
  const actual = (section ?? '')
    .split('\n')
    .filter((row) => row.startsWith('| **'))
    .map((row) => {
      const [name, ...amounts] = row.split('|').slice(1, -1);
      return [
        name.replaceAll('**', '').trim(),
        amounts.map((amount) => Number(amount.replace(/[^0-9.]/g, ''))),
      ];
    });
  const expected = parseModelPricingCatalog(rawCatalog).models.flatMap((model) => {
    const rates = (name: string, prices: PricingRates) => [
      name,
      [prices.input, prices.cachedInput, prices.output, Number(blendedPrice(prices).toFixed(4))],
    ];
    const tier = model.longPrompt;
    if (!tier) return [rates([model.name, model.variant].filter(Boolean).join(' '), model)];
    const threshold = `${tier.above / 1000}K`;
    return [
      rates(`${model.name} ≤${threshold}`, model),
      rates(`${model.name} >${threshold}`, tier),
    ];
  });

  expect(actual).toEqual(expected);
});
