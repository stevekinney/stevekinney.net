import { describe, expect, it } from 'vitest';

import type { ModelPricing } from '$lib/experiments/model-pricing';

import { buildCostVerdict } from './cost-verdict';
import type { SessionUsage } from './session-usage';
import { emptyTokenUsage } from './token-usage';
import type { TokenUsage } from './token-usage';

const model = (overrides: Partial<ModelPricing> & Pick<ModelPricing, 'id'>): ModelPricing => ({
  name: overrides.id,
  provider: 'Test',
  identifiers: [overrides.id],
  input: 1,
  cachedInput: 0.1,
  output: 2,
  ...overrides,
});

const models = [
  model({ id: 'costly', name: 'Costly', input: 10, cachedInput: 1, output: 50 }),
  model({ id: 'cheap', name: 'Cheap', maximumPromptTokens: 200_000 }),
  model({ id: 'middle', name: 'Middle', variant: 'Pro', input: 2, cachedInput: 0.2, output: 4 }),
];

const usage = (overrides: Partial<TokenUsage>): TokenUsage => ({
  ...emptyTokenUsage(),
  ...overrides,
});

const sessionOf = (
  entries: { model: string; usage: TokenUsage }[],
  largestPrompt = 1000,
): SessionUsage => {
  const total = emptyTokenUsage();
  for (const entry of entries) {
    for (const key of Object.keys(total) as (keyof TokenUsage)[]) total[key] += entry.usage[key];
  }

  return {
    files: [],
    models: entries.map((entry) => ({ ...entry, requests: 1, largestPrompt })),
    total,
    requests: entries.length,
    largestPrompt,
    reportedCost: null,
  };
};

describe('buildCostVerdict', () => {
  it('asks for counts when there are none', () => {
    const verdict = buildCostVerdict({ models, usage: emptyTokenUsage(), session: null });

    expect(verdict.headline).toBe('Enter token counts to see which model is cheapest.');
    expect(verdict.tone).toBeUndefined();
  });

  it('names the cheapest and the most expensive model for typed counts', () => {
    const verdict = buildCostVerdict({
      models,
      usage: usage({ uncachedInput: 1_000_000, output: 1_000_000 }),
      session: null,
    });

    expect(verdict.headline).toBe('Cheap is the cheapest model, at $3.00 for these token counts.');
    expect(verdict.detail).toBe('The most expensive is Costly, at $60.00.');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.steps).toEqual([
      'Drop in a Claude Code or Codex session to price real usage instead of an example.',
    ]);
  });

  it('flags a session that would cost much less elsewhere', () => {
    const total = usage({ uncachedInput: 1_000_000, output: 1_000_000 });
    const verdict = buildCostVerdict({
      models,
      usage: total,
      session: sessionOf([{ model: 'costly', usage: total }]),
    });

    expect(verdict.tone).toBe('caution');
    expect(verdict.headline).toContain('for this session');
    expect(verdict.detail).toContain('At API prices the session cost $60.00');
    expect(verdict.steps?.[0]).toContain('Try Cheap on a small task');
    expect(verdict.steps?.[0]).toContain('95%');
  });

  it('says so when the session already ran on the cheapest model', () => {
    const total = usage({ uncachedInput: 1_000_000, output: 1_000_000 });
    const verdict = buildCostVerdict({
      models,
      usage: total,
      session: sessionOf([{ model: 'cheap', usage: total }]),
    });

    expect(verdict.tone).toBe('good');
    expect(verdict.steps?.[0]).toBe(
      'The models this session used are already the cheapest that fit.',
    );
  });

  it('skips a free model when naming the cheapest, and says it was left out', () => {
    const withFree = [
      ...models,
      model({ id: 'free', name: 'Free', input: 0, cachedInput: 0, output: 0 }),
    ];
    const total = usage({ uncachedInput: 1_000_000, output: 1_000_000 });
    const verdict = buildCostVerdict({
      models: withFree,
      usage: total,
      session: sessionOf([{ model: 'costly', usage: total }]),
    });

    expect(verdict.headline).toContain('Cheap is the cheapest model, at');
    // The free model is the table's first row, so the answer can't call it left out.
    expect(verdict.detail).toContain(
      'Free costs nothing, so the answer names the cheapest model you pay for.',
    );
    expect(verdict.detail).not.toContain('left out');
    expect(verdict.steps?.[0]).toContain('95%');
  });

  it('does not call a session already cheapest when most of it was unpriced', () => {
    const priced = usage({ uncachedInput: 1_000_000, output: 0 });
    const unpriced = usage({ uncachedInput: 100_000_000, output: 0 });
    const verdict = buildCostVerdict({
      models,
      usage: usage({ uncachedInput: 101_000_000 }),
      session: sessionOf([
        { model: 'costly', usage: priced },
        { model: 'mystery-model', usage: unpriced },
      ]),
    });

    expect(verdict.tone).toBe('caution');
    expect(verdict.steps?.[0]).toContain('90%');
    expect(verdict.detail).toContain('on the priced models it used');
    expect(verdict.steps?.join(' ')).toContain('mystery-model isn’t in the price list');
  });

  it('treats a saving that rounds to zero as already cheapest', () => {
    const total = usage({ uncachedInput: 1_000_000 });
    const nearly = [
      model({ id: 'cheap', name: 'Cheap', input: 1 }),
      model({ id: 'twin', input: 0.999 }),
    ];
    const verdict = buildCostVerdict({
      models: nearly,
      usage: total,
      session: sessionOf([{ model: 'cheap', usage: total }]),
    });

    expect(verdict.steps?.[0]).toBe(
      'The models this session used are already the cheapest that fit.',
    );
  });

  it('names every model that ties for the most expensive', () => {
    const tied = [...models, model({ id: 'pricey', name: 'Pricey', input: 10, output: 50 })];
    const verdict = buildCostVerdict({
      models: tied,
      usage: usage({ uncachedInput: 1_000_000, output: 1_000_000 }),
      session: null,
    });

    expect(verdict.detail).toBe('The most expensive are Costly and Pricey, at $60.00 each.');
  });

  it('says a model fits only when another was left out for being too small', () => {
    const total = usage({ uncachedInput: 300_000, output: 1000 });
    const typed = buildCostVerdict({ models, usage: total, session: null });
    const loaded = buildCostVerdict({
      models,
      usage: total,
      session: sessionOf([{ model: 'costly', usage: total }], 300_000),
    });

    expect(typed.headline).not.toContain('that fits');
    expect(loaded.headline).toContain('is the cheapest model that fits, at');
  });

  it('leaves out models whose price tier is smaller than the largest prompt', () => {
    const total = usage({ uncachedInput: 300_000, output: 1000 });
    const verdict = buildCostVerdict({
      models,
      usage: total,
      session: sessionOf([{ model: 'costly', usage: total }], 300_000),
    });

    expect(verdict.headline).toContain('Middle Pro is the cheapest model that fits');
    expect(verdict.steps?.join(' ')).toContain('1 model was left out');
    expect(verdict.steps?.join(' ')).toContain('300K');
  });

  it('names models that are not in the price list and mixed-model sessions', () => {
    const first = usage({ uncachedInput: 1000, output: 100 });
    const second = usage({ uncachedInput: 500, output: 50 });
    const verdict = buildCostVerdict({
      models,
      usage: usage({ uncachedInput: 1500, output: 150 }),
      session: sessionOf([
        { model: 'costly', usage: first },
        { model: 'mystery-model', usage: second },
      ]),
    });
    const steps = (verdict.steps ?? []).join(' ');

    expect(steps).toContain('mystery-model isn’t in the price list');
    expect(steps).toContain('several models');
  });

  it('prices the typed counts, not the session, once the counts no longer match it', () => {
    const total = usage({ uncachedInput: 1_000_000, output: 1_000_000 });
    const verdict = buildCostVerdict({
      models,
      usage: usage({ uncachedInput: 10, output: 10 }),
      session: sessionOf([{ model: 'costly', usage: total }]),
    });

    expect(verdict.headline).toContain('for these token counts');
    expect(verdict.tone).toBeUndefined();
  });

  it('reports a problem when no model fits the largest prompt', () => {
    const only = [model({ id: 'small', maximumPromptTokens: 1000 })];
    const total = usage({ uncachedInput: 5000 });
    const verdict = buildCostVerdict({
      models: only,
      usage: total,
      session: sessionOf([{ model: 'small', usage: total }], 5000),
    });

    expect(verdict.tone).toBe('problem');
  });
});
