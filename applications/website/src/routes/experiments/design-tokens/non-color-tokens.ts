import type { Configuration } from './configuration';

/** shadcn's radius steps, as multiples of `--radius`. */
export const radiusMultipliers = {
  sm: 0.6,
  md: 0.8,
  lg: 1,
  xl: 1.4,
  '2xl': 1.8,
  '3xl': 2.2,
  '4xl': 2.6,
} as const;
export type RadiusStepName = keyof typeof radiusMultipliers;

/**
 * Tailwind's `--text-*` names, each placed at a whole number of ratio steps from the base size.
 * Tailwind's own scale runs from `xs` to `9xl`, so this one does too: stopping early would leave
 * the largest built-in sizes behind the rest.
 */
export const typeStepExponents = [
  ['xs', -2],
  ['sm', -1],
  ['base', 0],
  ['lg', 1],
  ['xl', 2],
  ['2xl', 3],
  ['3xl', 4],
  ['4xl', 5],
  ['5xl', 6],
  ['6xl', 7],
  ['7xl', 8],
  ['8xl', 9],
  ['9xl', 10],
] as const;
export type TypeStepName = (typeof typeStepExponents)[number][0];

export type TypeStep = {
  name: TypeStepName;
  /** Font size in rem. */
  size: number;
  /** Line height as a unitless multiplier. */
  lineHeight: number;
};

export type NonColorTokens = {
  radius: { base: number; steps: Record<RadiusStepName, number> };
  fonts: { sans: string; heading: string; mono: string };
  typeScale: TypeStep[];
  spacing: { base: number };
};

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** Small text keeps a loose 1.5 line height; each step above the base tightens it, to a floor. */
export const lineHeightFor = (exponent: number): number =>
  roundTo(exponent <= 0 ? 1.5 : Math.max(1.1, 1.5 - 0.04 * exponent), 3);

export const generateNonColorTokens = (configuration: Configuration): NonColorTokens => {
  const steps = Object.fromEntries(
    Object.entries(radiusMultipliers).map(([name, multiplier]) => [
      name,
      roundTo(configuration.radius * multiplier, 4),
    ]),
  ) as Record<RadiusStepName, number>;

  const { baseSize, ratio } = configuration.typeScale;
  return {
    radius: { base: configuration.radius, steps },
    fonts: { ...configuration.fonts },
    typeScale: typeStepExponents.map(([name, exponent]) => ({
      name,
      size: roundTo(baseSize * ratio ** exponent, 4),
      lineHeight: lineHeightFor(exponent),
    })),
    spacing: { base: configuration.spacing },
  };
};

/** Splits a CSS font-family list into names, without their quotes, for the Design Tokens format. */
export const fontFamilyNames = (cssList: string): string[] =>
  cssList
    .split(',')
    .map((name) => name.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter((name) => name.length > 0);
