import { colorFromHex, createColor, normalizeHue } from './color-math';
import type { Color } from './color-math';
import type { ExtraColorConfiguration, Harmony, SemanticColorName } from './configuration';
import { generateScale, neutralChromaCurve, neutralLightnessLadder, scaleFromSeed } from './scales';
import type { Scale } from './scales';

/** A brand with less chroma than this has no hue worth following. */
export const achromaticBrandThreshold = 0.01;

/**
 * The most a named color's hue may move toward the brand, in degrees. The smallest gap between
 * two neighboring named hues is red to rose, 8.9 degrees. This bound stays under half of that,
 * so no color is ever nearer its neighbor's hue than its own and amber is always amber.
 */
export const maximumHueNudge = 4;

/** How much of the way to the brand hue a color moves before the bound applies. */
export const hueNudgeStrength = 0.1;

/** The chroma factor never drops below this, so red stays red under a gray brand. */
export const minimumChromaFactor = 0.45;
/** A brand this chromatic or more leaves the named colors at their full Tailwind chroma. */
export const referenceBrandChroma = 0.2;

/** Tailwind 4's own 500 hue and chroma for each common color, read from its `theme.css`. */
export const namedColors = [
  { name: 'red', hue: 25.331, chroma: 0.237 },
  { name: 'orange', hue: 47.604, chroma: 0.213 },
  { name: 'amber', hue: 70.08, chroma: 0.188 },
  { name: 'yellow', hue: 86.047, chroma: 0.184 },
  { name: 'lime', hue: 130.85, chroma: 0.233 },
  { name: 'green', hue: 149.579, chroma: 0.219 },
  { name: 'emerald', hue: 162.48, chroma: 0.17 },
  { name: 'teal', hue: 182.503, chroma: 0.14 },
  { name: 'cyan', hue: 215.221, chroma: 0.143 },
  { name: 'sky', hue: 237.323, chroma: 0.169 },
  { name: 'blue', hue: 259.815, chroma: 0.214 },
  { name: 'indigo', hue: 277.117, chroma: 0.233 },
  { name: 'violet', hue: 292.717, chroma: 0.25 },
  { name: 'purple', hue: 303.9, chroma: 0.265 },
  { name: 'fuchsia', hue: 322.15, chroma: 0.295 },
  { name: 'pink', hue: 354.308, chroma: 0.241 },
  { name: 'rose', hue: 16.439, chroma: 0.246 },
] as const;

export type NamedColor = (typeof namedColors)[number];
export type NamedColorName = NamedColor['name'];

/** Which common color each semantic color starts from. */
export const semanticBaseColors: Record<SemanticColorName, NamedColorName> = {
  success: 'green',
  warning: 'amber',
  info: 'blue',
  destructive: 'red',
};

export const shortestHueDelta = (from: number, to: number): number => {
  const delta = normalizeHue(to - from);
  return delta > 180 ? delta - 360 : delta;
};

export const circularHueDistance = (first: number, second: number): number =>
  Math.abs(shortestHueDelta(first, second));

/** Moves a hue a bounded few degrees toward the brand's. A brand with no hue moves nothing. */
export const nudgeHue = (baseHue: number, brand: Color): number => {
  if (brand.c < achromaticBrandThreshold) return baseHue;
  const delta = shortestHueDelta(baseHue, brand.h) * hueNudgeStrength;
  const nudge = Math.min(maximumHueNudge, Math.max(-maximumHueNudge, delta));
  return normalizeHue(baseHue + nudge);
};

/** How much of a named color's own chroma survives: a muted brand makes a muted palette. */
export const chromaFactor = (brand: Color): number =>
  Math.min(1, Math.max(minimumChromaFactor, brand.c / referenceBrandChroma));

export const generateNamedScale = (color: NamedColor, brand: Color): Scale =>
  generateScale({
    name: color.name,
    hue: nudgeHue(color.hue, brand),
    peakChroma: color.chroma * chromaFactor(brand),
  });

export const generateNamedScales = (brand: Color): Record<NamedColorName, Scale> =>
  Object.fromEntries(
    namedColors.map((color) => [color.name, generateNamedScale(color, brand)]),
  ) as Record<NamedColorName, Scale>;

/**
 * A semantic color starts from its conventional hue, nudged toward the brand like the named
 * colors. A hand-picked color replaces that start and is kept exactly, like the brand.
 */
export const generateSemanticScale = (
  name: SemanticColorName,
  brand: Color,
  overrideHex: string | undefined,
): Scale => {
  const override = overrideHex ? colorFromHex(overrideHex) : null;
  if (override) return scaleFromSeed(name, override);
  const base = namedColors.find((color) => color.name === semanticBaseColors[name]);
  if (!base) throw new Error(`No base color for ${name}.`);
  return { ...generateNamedScale(base, brand), name };
};

/** The most chroma a tinted neutral may reach at its peak step. */
export const maximumNeutralChroma = 0.04;
/** A brand with this much chroma gives a neutral its full tint. */
export const neutralTintReferenceChroma = 0.05;

/**
 * A neutral scale leaning toward the brand's hue. A tint of zero is a pure gray; a brand with
 * little chroma of its own tints less, and a brand with no hue tints nothing.
 */
export const generateNeutralScale = (brand: Color, tint: number): Scale => {
  const brandShare = Math.min(1, brand.c / neutralTintReferenceChroma);
  return generateScale({
    name: 'neutral',
    hue: brand.h,
    peakChroma: maximumNeutralChroma * tint * brandShare,
    ladder: neutralLightnessLadder,
    curve: neutralChromaCurve,
  });
};

/**
 * Hue offsets from the brand, in degrees, for the second and third brand colors.
 * Complementary has one true answer (180), so its third color is a neighbor of the complement,
 * 150, which keeps the pair distinct from the second.
 */
export const harmonyOffsets: Record<Harmony, readonly [number, number]> = {
  analogous: [30, -30],
  complementary: [180, 150],
  'split-complementary': [150, 210],
  triadic: [120, 240],
};

export type ExtraColorRole = 'secondary' | 'tertiary';

/** The color for a derived extra brand color: the brand's lightness and chroma, a new hue. */
export const deriveHarmonyColor = (brand: Color, harmony: Harmony, role: ExtraColorRole): Color => {
  const offset = harmonyOffsets[harmony][role === 'secondary' ? 0 : 1];
  return createColor(brand.l, brand.c, brand.h + offset);
};

/** Builds the scale for an extra brand color, or null when it is turned off. */
export const generateExtraScale = (
  name: string,
  role: ExtraColorRole,
  configuration: ExtraColorConfiguration,
  brand: Color,
  harmony: Harmony,
): Scale | null => {
  if (configuration.mode === 'off') return null;
  const seed =
    configuration.mode === 'hand-picked'
      ? colorFromHex(configuration.color)
      : deriveHarmonyColor(brand, harmony, role);
  return seed ? scaleFromSeed(name, seed) : null;
};
