import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { fontFamilyNames, generateNonColorTokens, lineHeightFor } from './non-color-tokens';

describe('generateNonColorTokens', () => {
  it('keeps the base radius and derives shadcn’s steps from it', () => {
    const { radius } = generateNonColorTokens(defaultConfiguration);
    expect(radius.base).toBe(0.625);
    expect(radius.steps.sm).toBeCloseTo(0.375, 4);
    expect(radius.steps.lg).toBe(0.625);
    expect(radius.steps['4xl']).toBeCloseTo(1.625, 4);
  });

  it('puts the base step at the base size and each step a ratio apart', () => {
    const { typeScale } = generateNonColorTokens({
      ...defaultConfiguration,
      typeScale: { baseSize: 1, ratio: 1.25 },
    });
    const byName = Object.fromEntries(typeScale.map((step) => [step.name, step.size]));
    expect(byName.base).toBe(1);
    expect(byName.lg).toBe(1.25);
    expect(byName.xl).toBe(1.5625);
    expect(byName.sm).toBe(0.8);
    expect(typeScale.map((step) => step.name)).toEqual([
      'xs',
      'sm',
      'base',
      'lg',
      'xl',
      '2xl',
      '3xl',
      '4xl',
      '5xl',
      '6xl',
      '7xl',
      '8xl',
      '9xl',
    ]);
  });

  it('grows monotonically and tightens line height as sizes grow', () => {
    const { typeScale } = generateNonColorTokens(defaultConfiguration);
    for (let index = 1; index < typeScale.length; index += 1) {
      expect(typeScale[index].size).toBeGreaterThan(typeScale[index - 1].size);
      expect(typeScale[index].lineHeight).toBeLessThanOrEqual(typeScale[index - 1].lineHeight);
    }
    expect(lineHeightFor(-2)).toBe(1.5);
    expect(lineHeightFor(10)).toBe(1.1);
  });

  it('passes spacing and fonts through', () => {
    const tokens = generateNonColorTokens({ ...defaultConfiguration, spacing: 0.3 });
    expect(tokens.spacing.base).toBe(0.3);
    expect(tokens.fonts.sans).toBe("'Geist Variable', sans-serif");
  });
});

describe('fontFamilyNames', () => {
  it('splits a CSS list and strips quotes', () => {
    expect(fontFamilyNames("'Geist Variable', sans-serif")).toEqual([
      'Geist Variable',
      'sans-serif',
    ]);
    expect(fontFamilyNames('"Inter",system-ui')).toEqual(['Inter', 'system-ui']);
  });

  it('keeps a comma inside a quoted name with the name', () => {
    expect(fontFamilyNames("'ACME, Inc.', sans-serif")).toEqual(['ACME, Inc.', 'sans-serif']);
    expect(fontFamilyNames('"A, B", \'C, D\', serif')).toEqual(['A, B', 'C, D', 'serif']);
  });
});
