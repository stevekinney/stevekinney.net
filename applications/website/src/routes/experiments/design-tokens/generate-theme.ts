import { colorFromHex, colorToHex } from './color-math';
import type { Color } from './color-math';
import { InvalidConfigurationError, parseConfiguration, semanticColorNames } from './configuration';
import type { Configuration } from './configuration';
import { generateNonColorTokens } from './non-color-tokens';
import type { NonColorTokens } from './non-color-tokens';
import {
  generateExtraScale,
  generateNamedScales,
  generateNeutralScale,
  generateSemanticScale,
  namedColors,
} from './palette';
import { assignRoles } from './roles';
import type { ContrastEntry, RoleSet, ThemeMode, ThemeScales } from './roles';
import { scaleFromSeed } from './scales';
import type { Scale, ScaleStep } from './scales';

export type Theme = {
  /** The validated configuration the theme was built from, with hex colors normalized. */
  configuration: Configuration;
  brand: {
    color: Color;
    hex: string;
    /** The step of the brand scale that holds the brand color exactly. */
    step: ScaleStep;
  };
  scales: ThemeScales;
  /** Every scale in the order the output files list them. */
  scaleList: Scale[];
  roles: Record<ThemeMode, RoleSet>;
  contrast: Record<ThemeMode, ContrastEntry[]>;
  nonColor: NonColorTokens;
  /** Plain statements about decisions the generator made, for the reader and for an agent. */
  notes: string[];
};

const buildScales = (configuration: Configuration, brand: Color): ThemeScales => ({
  brand: scaleFromSeed('brand', brand),
  brandSecondary: generateExtraScale(
    'brand-secondary',
    'secondary',
    configuration.secondary,
    brand,
    configuration.harmony,
  ),
  brandTertiary: generateExtraScale(
    'brand-tertiary',
    'tertiary',
    configuration.tertiary,
    brand,
    configuration.harmony,
  ),
  neutral: generateNeutralScale(brand, configuration.neutralTint),
  semantic: Object.fromEntries(
    semanticColorNames.map((name) => [
      name,
      generateSemanticScale(name, brand, configuration.semanticOverrides[name]),
    ]),
  ) as ThemeScales['semantic'],
  named: generateNamedScales(brand),
});

/** Every scale in output order: brand colors, neutral, semantic colors, then the common colors. */
export const listScales = (scales: ThemeScales): Scale[] => [
  scales.brand,
  ...(scales.brandSecondary ? [scales.brandSecondary] : []),
  ...(scales.brandTertiary ? [scales.brandTertiary] : []),
  scales.neutral,
  ...semanticColorNames.map((name) => scales.semantic[name]),
  ...namedColors.map((color) => scales.named[color.name]),
];

/**
 * Builds the whole theme from a configuration. The input is validated first, so a bad hex or
 * an out-of-range number throws an `InvalidConfigurationError` with a readable message instead of
 * becoming NaN somewhere in the color math.
 */
export const generateTheme = (input: Configuration): Theme => {
  const parsed = parseConfiguration(input);
  if (!parsed.success) throw new InvalidConfigurationError(parsed.message);
  const { configuration } = parsed;

  const brandColor = colorFromHex(configuration.brand);
  if (!brandColor)
    throw new InvalidConfigurationError(`Brand color ${configuration.brand} is not a hex color.`);

  const scales = buildScales(configuration, brandColor);
  if (!scales.brand.seedStep) throw new Error('The brand scale has no seed step.');
  const light = assignRoles('light', scales);
  const dark = assignRoles('dark', scales);

  const brandHex = colorToHex(brandColor);
  const notes: string[] = [
    `Your brand color ${brandHex} is brand-${scales.brand.seedStep}, exactly as typed. The rest of the brand scale is generated around it, so the other steps are derived and this one is not.`,
    '`shadcn`’s `secondary`, `accent` and `muted` stay quiet neutral surfaces tinted toward the brand. The brand scales and the `success`, `warning` and `info` colors are the only places brand hues appear.',
    `The named colors are bundled with the token files but are left out of the stylesheet by default, because \`--color-red-500\` and its siblings are Tailwind's own names and overriding them would change every \`bg-red-500\` in the app. The tinted neutral scale does override \`--color-neutral-*\`, so neutral utilities follow the brand; delete that block to keep Tailwind's gray.`,
    `The stylesheet's type scale replaces the size and line height of every Tailwind \`text-*\` utility, so \`text-xs\` and \`text-sm\` come out smaller than Tailwind's own at the defaults. Delete the type scale block to keep Tailwind's sizes.`,
    `Nova uses the destructive color as text on a tinted background. The token files also include destructive-foreground for custom components with a solid destructive fill.`,
    ...(brandColor.c < 0.01
      ? [
          'The brand color has no hue, so the neutral scale stays gray, derived brand colors are gray, and the common colors are not nudged toward it. Pick the second and third colors by hand for color.',
        ]
      : []),
    ...light.notes,
    ...dark.notes,
  ];

  const primaryVersusBackground = light.contrast.find(
    (entry) => entry.foreground === 'primary' && entry.background === 'background',
  );
  if (primaryVersusBackground && !primaryVersusBackground.passes) {
    notes.push(
      `light: the primary fill is ${primaryVersusBackground.ratio}:1 against the background, below ${primaryVersusBackground.threshold}:1, so primary buttons will not stand out from the page. A darker brand color fixes it.`,
    );
  }

  return {
    configuration,
    brand: { color: brandColor, hex: brandHex, step: scales.brand.seedStep },
    scales,
    scaleList: listScales(scales),
    roles: { light: light.roles, dark: dark.roles },
    contrast: { light: light.contrast, dark: dark.contrast },
    nonColor: generateNonColorTokens(configuration),
    notes,
  };
};

export type ThemeResult = { success: true; theme: Theme } | { success: false; message: string };

/** Validates untrusted input and builds the theme, returning the message instead of throwing. */
export const safeGenerateTheme = (input: unknown): ThemeResult => {
  const parsed = parseConfiguration(input);
  if (!parsed.success) return { success: false, message: parsed.message };
  return { success: true, theme: generateTheme(parsed.configuration) };
};
