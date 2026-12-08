import { formatNumber, formatOklch } from './color-math';
import type { Theme } from './generate-theme';
import { googleFontsStylesheet } from './google-fonts';
import { radiusMultipliers } from './non-color-tokens';
import { addedRoleNames, roleNames, shadcnRoleNames } from './roles';
import type { RoleName, ThemeMode } from './roles';
import { scaleEntries } from './scales';
import type { Scale } from './scales';

export type StylesheetOptions = {
  /**
   * Emit the tinted neutral scale as `--color-neutral-*`, replacing Tailwind's own. Default true:
   * the tint is part of the brand, and shadcn's neutral base color expects neutral utilities to
   * follow it.
   */
  overrideNeutral?: boolean;
  /**
   * Also emit the semantic scales and the 17 common colors. Default false: their names are
   * Tailwind's (`--color-red-500` and the rest), so emitting them changes every `bg-red-500`
   * already in the app. The token files always carry them.
   */
  includeNamedPalette?: boolean;
};

/** The roles that become CSS variables in the stylesheet: shadcn's, plus the added colors. */
export const stylesheetRoleNames: readonly RoleName[] = [...shadcnRoleNames, ...addedRoleNames];

const scaleLines = (scale: Scale): string[] =>
  scaleEntries(scale).map(
    ({ step, color }) => `  --color-${scale.name}-${step}: ${formatOklch(color)};`,
  );

const remValue = (value: number): string => `${formatNumber(value, 4)}rem`;

const fontLines = (theme: Theme): string[] => {
  const { sans, heading, mono } = theme.nonColor.fonts;
  return [
    `  --font-heading: ${heading === sans ? 'var(--font-sans)' : heading};`,
    `  --font-sans: ${sans};`,
    `  --font-mono: ${mono};`,
  ];
};

const radiusLines = (): string[] =>
  Object.entries(radiusMultipliers).map(([name, multiplier]) => {
    const expression =
      multiplier === 1 ? 'var(--radius)' : `calc(var(--radius) * ${formatNumber(multiplier, 2)})`;
    return `  --radius-${name}: ${expression};`;
  });

const roleLines = (theme: Theme, mode: ThemeMode): string[] =>
  stylesheetRoleNames.map((name) => `  --${name}: ${formatOklch(theme.roles[mode][name].color)};`);

const textLines = (theme: Theme): string[] =>
  theme.nonColor.typeScale.flatMap((step) => [
    `  --text-${step.name}: ${remValue(step.size)};`,
    `  --text-${step.name}--line-height: ${formatNumber(step.lineHeight, 3)};`,
  ]);

/**
 * The stylesheet to paste over the matching part of a shadcn and Tailwind 4 app's `app.css`:
 * the theme blocks and a Google Fonts import when a listed family is used. Colors are `oklch()`.
 */
export const generateStylesheet = (theme: Theme, options: StylesheetOptions = {}): string => {
  const overrideNeutral = options.overrideNeutral ?? true;
  const includeNamedPalette = options.includeNamedPalette ?? false;
  const fontsStylesheet = googleFontsStylesheet(theme.nonColor.fonts);

  const brandScales = [
    theme.scales.brand,
    theme.scales.brandSecondary,
    theme.scales.brandTertiary,
  ].filter((scale): scale is Scale => scale !== null);

  const themeLines: string[] = [];
  const section = (title: string, lines: string[]): void => {
    if (themeLines.length > 0) themeLines.push('');
    themeLines.push(`  /* ${title} */`, ...lines);
  };
  section(
    'Brand scales. These names are new, so they cannot collide with shadcn or Tailwind.',
    brandScales.flatMap(scaleLines),
  );
  if (overrideNeutral) {
    section(
      'Neutral, tinted toward the brand. This replaces Tailwind’s own neutral; delete it to keep that.',
      scaleLines(theme.scales.neutral),
    );
  }
  if (includeNamedPalette) {
    section(
      'Semantic scales.',
      (['success', 'warning', 'info', 'destructive'] as const).flatMap((name) =>
        scaleLines(theme.scales.semantic[name]),
      ),
    );
    section(
      'Common colors, harmonized with the brand. These replace Tailwind’s own.',
      Object.values(theme.scales.named).flatMap(scaleLines),
    );
  }
  section('Spacing: Tailwind multiplies this by every spacing utility.', [
    `  --spacing: ${remValue(theme.nonColor.spacing.base)};`,
  ]);
  section(
    'Type scale. This replaces the size and line height of every Tailwind text-* utility, including text-xs and text-sm; delete this block to keep Tailwind’s own.',
    textLines(theme),
  );

  const lines = [
    ...(fontsStylesheet ? [`@import url('${fontsStylesheet}');`, ''] : []),
    '@custom-variant dark (&:is(.dark *));',
    '',
    '@theme inline {',
    ...fontLines(theme),
    ...stylesheetRoleNames.map((name) => `  --color-${name}: var(--${name});`),
    ...radiusLines(),
    '}',
    '',
    '@theme {',
    ...themeLines,
    '}',
    '',
    ':root {',
    `  --radius: ${remValue(theme.nonColor.radius.base)};`,
    ...roleLines(theme, 'light'),
    '}',
    '',
    '.dark {',
    ...roleLines(theme, 'dark'),
    '}',
    '',
  ];
  return lines.join('\n');
};

/**
 * Every CSS variable the preview needs for one mode, keyed by the same names the stylesheet uses:
 * each role as `--background`, `--primary` and so on (plus `--destructive-foreground`, which only
 * the preview reads), every scale as `--color-brand-500`, and the radius, fonts, spacing, and type
 * scale. Apply it to a container's style and everything inside follows the theme.
 */
export const cssVariableMap = (theme: Theme, mode: ThemeMode): Record<string, string> => {
  const variables: Record<string, string> = {};
  for (const name of roleNames) {
    variables[`--${name}`] = formatOklch(theme.roles[mode][name].color);
  }
  variables['--radius'] = remValue(theme.nonColor.radius.base);
  for (const [name, multiplier] of Object.entries(radiusMultipliers)) {
    variables[`--radius-${name}`] =
      multiplier === 1 ? 'var(--radius)' : `calc(var(--radius) * ${formatNumber(multiplier, 2)})`;
  }
  const { sans, heading, mono } = theme.nonColor.fonts;
  variables['--font-sans'] = sans;
  variables['--font-heading'] = heading === sans ? 'var(--font-sans)' : heading;
  variables['--font-mono'] = mono;
  variables['--spacing'] = remValue(theme.nonColor.spacing.base);
  for (const step of theme.nonColor.typeScale) {
    variables[`--text-${step.name}`] = remValue(step.size);
    variables[`--text-${step.name}--line-height`] = formatNumber(step.lineHeight, 3);
  }
  for (const scale of theme.scaleList) {
    for (const { step, color } of scaleEntries(scale)) {
      variables[`--color-${scale.name}-${step}`] = formatOklch(color);
    }
  }
  return variables;
};
