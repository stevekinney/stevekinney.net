import { colorToHex, formatOklch } from './color-math';
import type { Color } from './color-math';
import type { SemanticColorName } from './configuration';
import type { Theme } from './generate-theme';
import { generateSemanticScale } from './palette';
import { semanticDefaultSteps } from './roles';
import type { ContrastEntry, ThemeMode } from './roles';
import { cssVariableMap } from './stylesheet';
import type { Scale } from './scales';

/** The inline style that applies one mode's variables to the preview, and nothing else. */
export const previewStyle = (theme: Theme, mode: ThemeMode): string =>
  Object.entries(cssVariableMap(theme, mode))
    // The scale variables are for the stylesheet. The mock reads only roles, radius, fonts,
    // spacing, and the type scale.
    .filter(([name]) => !name.startsWith('--color-'))
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ');

/** The brand color for an extra scale, or null when the scale is off. */
export const extraColorHex = (scale: Scale | null): string | null =>
  scale?.seed ? colorToHex(scale.seed) : null;

/** The color a semantic role has in light mode now, whether derived or picked by hand. */
export const semanticFillHex = (theme: Theme, name: SemanticColorName): string =>
  colorToHex(theme.roles.light[name].color);

/** The color a semantic role would have with no override, so a reset can say where it lands. */
export const derivedSemanticHex = (theme: Theme, name: SemanticColorName): string => {
  const scale = generateSemanticScale(name, theme.brand.color, undefined);
  return colorToHex(scale.steps[semanticDefaultSteps[name].light]);
};

export const oklchLabel = (color: Color): string => formatOklch(color);

export type ContrastSummary = {
  requiredPassing: number;
  requiredTotal: number;
  advisoryFailing: number;
};

export const summarizeContrast = (entries: readonly ContrastEntry[]): ContrastSummary => {
  const required = entries.filter((entry) => entry.required);
  return {
    requiredPassing: required.filter((entry) => entry.passes).length,
    requiredTotal: required.length,
    advisoryFailing: entries.filter((entry) => !entry.required && !entry.passes).length,
  };
};

/** The verdict for one pair in words, so it never depends on color. */
export const contrastVerdict = (entry: ContrastEntry): string => {
  if (entry.passes) return 'Passes';
  return entry.required ? 'Fails' : 'Falls short (advisory)';
};

/** The sentence a screen reader hears after the theme changes. */
export const themeAnnouncement = (summary: ContrastSummary, mode: ThemeMode): string => {
  const advisory =
    summary.advisoryFailing === 0
      ? ''
      : ` ${summary.advisoryFailing} advisory ${summary.advisoryFailing === 1 ? 'pair falls' : 'pairs fall'} short.`;
  return `Theme updated. In ${mode} mode, ${summary.requiredPassing} of ${summary.requiredTotal} required contrast checks pass.${advisory}`;
};

/** How many lines a file holds. A final newline ends the last line; it does not start another. */
export const countLines = (content: string): number => {
  if (content === '') return 0;
  const breaks = content.split('\n').length - 1;

  return content.endsWith('\n') ? breaks : breaks + 1;
};
