import { createColor } from './color-math';
import type { Color } from './color-math';

export const scaleSteps = [
  '50',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
  '950',
] as const;
export type ScaleStep = (typeof scaleSteps)[number];

/**
 * The lightness ladder for every colored scale, one OKLCH lightness per step. The values are
 * Tailwind 4's own `blue` ladder, so a generated scale is interchangeable with a built-in one.
 */
export const colorLightnessLadder: readonly number[] = [
  0.97, 0.932, 0.882, 0.809, 0.707, 0.623, 0.546, 0.488, 0.424, 0.379, 0.282,
];

/** Tailwind 4's `neutral` ladder, which runs a little wider than the colored one. */
export const neutralLightnessLadder: readonly number[] = [
  0.985, 0.97, 0.922, 0.87, 0.708, 0.556, 0.439, 0.371, 0.269, 0.205, 0.145,
];

/**
 * Chroma at each step as a share of the scale's peak chroma. It rises to the peak at 500 and
 * falls toward both ends, because very light and very dark colors have little room for chroma
 * and the pale and deep ends of a scale read as tints and shades, not as separate hues.
 */
export const colorChromaCurve: readonly number[] = [
  0.1, 0.22, 0.45, 0.7, 0.88, 1, 0.94, 0.82, 0.68, 0.52, 0.38,
];

/** Neutrals keep more of their tint toward the light end, where a surface covers the most area. */
export const neutralChromaCurve: readonly number[] = [
  0.35, 0.45, 0.6, 0.75, 0.9, 1, 1, 0.95, 0.85, 0.75, 0.6,
];

/** No scale gets a peak chroma above this, which is roughly what sRGB can hold at any lightness. */
export const maximumPeakChroma = 0.32;

/** A scale whose peak chroma is below this has no usable hue. */
export const achromaticPeakThreshold = 0.002;

export type Scale = {
  name: string;
  /** The hue every step shares, or null when the scale is gray. */
  hue: number | null;
  steps: Record<ScaleStep, Color>;
  /** The color the scale was built around, when it was built around one. */
  seed: Color | null;
  /** The step that holds the seed exactly. Null for a scale with no seed. */
  seedStep: ScaleStep | null;
};

export type ScaleOptions = {
  name: string;
  hue: number;
  peakChroma: number;
  ladder?: readonly number[];
  curve?: readonly number[];
  /** Replace the step nearest this color's lightness with the color itself. */
  snapTo?: Color;
};

export const nearestStepIndex = (lightness: number, ladder: readonly number[]): number => {
  let nearest = 0;
  for (let index = 1; index < ladder.length; index += 1) {
    if (Math.abs(ladder[index] - lightness) < Math.abs(ladder[nearest] - lightness)) {
      nearest = index;
    }
  }
  return nearest;
};

/**
 * Builds an 11-step scale: lightness follows the ladder, chroma follows the curve scaled by
 * `peakChroma`, and every step is gamut-mapped into sRGB at its own lightness and hue.
 *
 * Every step keeps the seed's hue. OKLCH hue is perceptually uniform, so holding it constant
 * keeps a scale reading as one color; Tailwind's hand-tuned hue drift is not reproduced. If
 * a snapped step sits between its neighbors in lightness it cannot break the ordering: the
 * seed is closer to its own ladder value than to either neighbor's, so it lies between them.
 */
export const generateScale = (options: ScaleOptions): Scale => {
  const ladder = options.ladder ?? colorLightnessLadder;
  const curve = options.curve ?? colorChromaCurve;
  const peakChroma = Math.min(Math.max(options.peakChroma, 0), maximumPeakChroma);
  const entries = scaleSteps.map((step, index): [ScaleStep, Color] => [
    step,
    createColor(ladder[index], peakChroma * curve[index], options.hue),
  ]);
  const steps = Object.fromEntries(entries) as Record<ScaleStep, Color>;

  let seedStep: ScaleStep | null = null;
  if (options.snapTo) {
    seedStep = scaleSteps[nearestStepIndex(options.snapTo.l, ladder)];
    steps[seedStep] = options.snapTo;
  }

  return {
    name: options.name,
    hue: peakChroma < achromaticPeakThreshold ? null : options.hue,
    steps,
    seed: options.snapTo ?? null,
    seedStep,
  };
};

/**
 * Builds a scale around a chosen color: the color becomes the step nearest its lightness, and
 * the rest of the scale takes its hue and a chroma curve scaled so that step has the seed's
 * own chroma.
 */
export const scaleFromSeed = (name: string, seed: Color): Scale => {
  const index = nearestStepIndex(seed.l, colorLightnessLadder);
  return generateScale({
    name,
    hue: seed.h,
    peakChroma: seed.c / colorChromaCurve[index],
    snapTo: seed,
  });
};

export const scaleEntries = (scale: Scale): { step: ScaleStep; color: Color }[] =>
  scaleSteps.map((step) => ({ step, color: scale.steps[step] }));
