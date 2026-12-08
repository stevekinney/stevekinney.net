import { describe, expect, it } from 'vitest';

import { describeVerdict } from '$lib/experiments/verdict';

import { delegationVerdict } from './delegation-verdict';
import { evaluate } from './economics';
import { applyPreset, findPreset } from './presets';
import { defaultScenario, toInputs } from './scenario';
import type { Scenario } from './scenario';

const verdictFor = (scenario: Scenario) =>
  delegationVerdict(
    evaluate(toInputs(scenario, { id: 'sonnet', name: 'Sonnet', input: 2, output: 10 })),
    scenario.sharedTokens,
  );

const base = defaultScenario('sonnet');
const preset = (id: string): Scenario => applyPreset(findPreset(id)!, base);

describe('delegationVerdict', () => {
  it('says one worker is the solo session and asks for more workers', () => {
    const verdict = verdictFor({ ...base, workers: 1 });

    expect(verdict.headline).toBe('One worker is just the solo session.');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.steps?.[0]).toContain('Raise Workers');
  });

  it('asks for minutes when there is no work', () => {
    const verdict = verdictFor({ ...base, soloMinutes: 0, integrationMinutes: 0 });

    expect(verdict.headline).toBe('There’s no work to speed up.');
  });

  it('calls a faster but pricier default a caution, with the dollars and the shared context', () => {
    const verdict = verdictFor(base);

    expect(verdict.tone).toBe('caution');
    expect(verdict.headline).toBe(
      'Faster, but not worth the cost: 1.33× faster for 1.53× the cost.',
    );
    expect(verdict.detail).toMatch(/\$\d+\.\d{2}.*\$\d+\.\d{2}.*uncached/);
    expect(verdict.steps?.join(' ')).toContain('50K of shared context, read 4 times');
  });

  it('suggests the fastest worker count when the chosen one is past it', () => {
    const verdict = verdictFor({ ...base, workers: 12 });

    expect(verdict.steps?.[0]).toContain('Use 3 or 4 workers instead');
  });

  it('names the shared context as the cause when four reviewers read the same code', () => {
    const verdict = verdictFor(preset('four-reviewers'));

    expect(verdict.tone).toBe('caution');
    expect(verdict.steps?.join(' ')).toContain('shared context');
  });

  it('calls independent work worth it, and differs from the reviewers preset', () => {
    const files = verdictFor(preset('ten-files'));

    expect(files.tone).toBe('good');
    expect(files.headline).toMatch(/^Worth fanning out/);
    expect(files.headline).not.toBe(verdictFor(preset('four-reviewers')).headline);
    expect(files.steps?.length).toBeGreaterThan(0);
  });

  it('flags a fan-out that finishes later than the solo session as a problem', () => {
    const verdict = verdictFor({ ...base, soloMinutes: 5, integrationMinutes: 4 });

    expect(verdict.tone).toBe('problem');
    expect(verdict.headline).toBe('Fanning out is slower than doing it in one session.');
    expect(verdict.steps?.join(' ')).toContain('Keep it in one session');
  });

  it('calls a tiny speedup barely faster', () => {
    const verdict = verdictFor({ ...base, serialFraction: 0.9, integrationMinutes: 0 });

    expect(verdict.headline).toMatch(/^Barely faster/);
  });

  it('always gives at least one step, and no more than three', () => {
    for (const workers of [1, 2, 4, 8, 32]) {
      for (const scenario of [base, preset('ten-files'), preset('four-reviewers')]) {
        const { steps } = describeVerdict(verdictFor({ ...scenario, workers }));

        expect(steps.length).toBeGreaterThan(0);
        expect(steps.length).toBeLessThanOrEqual(3);
      }
    }
  });
});
