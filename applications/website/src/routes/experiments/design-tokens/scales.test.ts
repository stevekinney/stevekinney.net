import { describe, expect, it } from 'vitest';

import { colorFromHex, colorToHex, formatOklch, isOklchInGamut } from './color-math';
import {
  colorChromaCurve,
  colorLightnessLadder,
  generateScale,
  neutralLightnessLadder,
  scaleEntries,
  scaleFromSeed,
  scaleSteps,
} from './scales';

const seed = (hex: string) => {
  const color = colorFromHex(hex);
  if (!color) throw new Error(`bad hex ${hex}`);
  return color;
};

const varied = [
  '#4f46e5',
  '#fde047',
  '#0b1f4b',
  '#808080',
  '#ffffff',
  '#000000',
  '#e11d48',
  '#10b981',
];

describe('scale ladders', () => {
  it('descend strictly and have one entry per step', () => {
    for (const ladder of [colorLightnessLadder, neutralLightnessLadder]) {
      expect(ladder).toHaveLength(scaleSteps.length);
      for (let index = 1; index < ladder.length; index += 1) {
        expect(ladder[index]).toBeLessThan(ladder[index - 1]);
      }
    }
  });

  it('has a chroma curve that peaks at 500 and falls toward both ends', () => {
    const peak = colorChromaCurve.indexOf(Math.max(...colorChromaCurve));
    expect(scaleSteps[peak]).toBe('500');
    for (let index = 1; index <= peak; index += 1) {
      expect(colorChromaCurve[index]).toBeGreaterThan(colorChromaCurve[index - 1]);
    }
    for (let index = peak + 1; index < colorChromaCurve.length; index += 1) {
      expect(colorChromaCurve[index]).toBeLessThan(colorChromaCurve[index - 1]);
    }
  });
});

describe('generateScale', () => {
  it('follows the ladder in lightness and keeps one hue', () => {
    const scale = generateScale({ name: 'test', hue: 200, peakChroma: 0.12 });
    scaleEntries(scale).forEach(({ color }, index) => {
      expect(color.l).toBeCloseTo(colorLightnessLadder[index], 4);
      expect(color.h).toBe(200);
      expect(isOklchInGamut(color)).toBe(true);
    });
    expect(scale.hue).toBe(200);
    expect(scale.seedStep).toBeNull();
  });

  it('peaks in chroma at 500 when the peak is inside the gamut', () => {
    const scale = generateScale({ name: 'test', hue: 250, peakChroma: 0.1 });
    const chromas = scaleEntries(scale).map(({ color }) => color.c);
    expect(Math.max(...chromas)).toBe(scale.steps['500'].c);
    expect(chromas[0]).toBeLessThan(chromas[5]);
    expect(chromas[10]).toBeLessThan(chromas[5]);
  });

  it('gamut-maps steps that cannot hold the requested chroma', () => {
    const scale = generateScale({ name: 'test', hue: 130, peakChroma: 0.3 });
    expect(scale.steps['50'].c).toBeLessThan(0.3 * 0.1 + 1e-9);
    scaleEntries(scale).forEach(({ color }) => expect(isOklchInGamut(color)).toBe(true));
  });

  it('is gray, with no hue, when the peak chroma is zero', () => {
    const scale = generateScale({ name: 'gray', hue: 120, peakChroma: 0 });
    expect(scale.hue).toBeNull();
    scaleEntries(scale).forEach(({ color }) => expect(color.c).toBe(0));
  });

  it('caps the peak chroma', () => {
    const scale = generateScale({ name: 'test', hue: 140, peakChroma: 5 });
    expect(Math.max(...scaleEntries(scale).map(({ color }) => color.c))).toBeLessThanOrEqual(0.32);
  });
});

describe('scaleFromSeed', () => {
  it.each(varied)('is strictly monotonic in lightness for %s', (hex) => {
    const scale = scaleFromSeed('brand', seed(hex));
    const lightness = scaleEntries(scale).map(({ color }) => color.l);
    for (let index = 1; index < lightness.length; index += 1) {
      expect(lightness[index], `${hex} step ${scaleSteps[index]}`).toBeLessThan(
        lightness[index - 1],
      );
    }
  });

  it.each(varied)('holds the exact input at its nearest step for %s', (hex) => {
    const color = seed(hex);
    const scale = scaleFromSeed('brand', color);
    expect(scale.seedStep).not.toBeNull();
    const step = scale.seedStep!;
    expect(scale.steps[step]).toBe(color);
    expect(colorToHex(scale.steps[step])).toBe(hex);
    // The printed oklch() form of that step is the same color.
    expect(formatOklch(scale.steps[step])).toBe(formatOklch(color));
  });

  it('chooses the step whose ladder lightness is nearest the seed', () => {
    expect(scaleFromSeed('brand', seed('#4f46e5')).seedStep).toBe('700');
    expect(scaleFromSeed('brand', seed('#fde047')).seedStep).toBe('200');
    expect(scaleFromSeed('brand', seed('#0b1f4b')).seedStep).toBe('950');
    expect(scaleFromSeed('brand', seed('#ffffff')).seedStep).toBe('50');
    expect(scaleFromSeed('brand', seed('#000000')).seedStep).toBe('950');
  });

  it('gives every other step the seed hue', () => {
    const color = seed('#4f46e5');
    const scale = scaleFromSeed('brand', color);
    scaleEntries(scale).forEach(({ step, color: stepColor }) => {
      if (step !== scale.seedStep && stepColor.c > 0) {
        expect(Math.abs(stepColor.h - color.h), step).toBeLessThan(0.011);
      }
    });
  });

  it('makes a gray brand a gray scale', () => {
    const scale = scaleFromSeed('brand', seed('#808080'));
    expect(scale.hue).toBeNull();
    scaleEntries(scale).forEach(({ color }) => expect(color.c).toBe(0));
  });
});
