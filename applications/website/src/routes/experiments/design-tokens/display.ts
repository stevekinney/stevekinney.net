import { colorToHex, formatOklch } from './color-math';
import type { Color } from './color-math';
import type { SemanticColorName } from './configuration';
import type { Theme } from './generate-theme';
import { generateSemanticScale } from './palette';
import { destructiveFillStep, semanticDefaultSteps } from './roles';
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
  const step =
    name === 'destructive'
      ? destructiveFillStep(scale, 'light', theme.roles.light.background.color)
      : semanticDefaultSteps[name].light;
  return colorToHex(scale.steps[step]);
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

/**
 * The verdict for one pair in words, so it never depends on color. An advisory pair falls short
 * instead of failing, because the generator reports it and does not enforce it.
 */
export const contrastVerdict = (entry: ContrastEntry): string => {
  if (entry.passes) return 'Passes';
  return entry.required ? 'Fails' : 'Falls short';
};

/**
 * What a row says under its pair, or null when that would only repeat the pair. Most descriptions
 * are the pair's own name again, so the report shows the few that add something.
 */
export const contrastRowDetail = (entry: ContrastEntry): string | null => {
  const detail = entry.description.replace(/\s*\([^)]*\)\s*$/, '');
  const plain = (text: string): string => text.replace(/\bthe /g, '');

  return plain(detail) === `${entry.foreground} on ${entry.background}` ? null : detail;
};

export type ContrastGroups = {
  /** Pairs under their threshold: the failing required ones first, then the advisory ones. */
  shortfalls: ContrastEntry[];
  passing: ContrastEntry[];
};

/** Splits the pairs so a report can lead with the ones that need a look. */
export const groupContrast = (entries: readonly ContrastEntry[]): ContrastGroups => {
  const short = entries.filter((entry) => !entry.passes);

  return {
    shortfalls: [
      ...short.filter((entry) => entry.required),
      ...short.filter((entry) => !entry.required),
    ],
    passing: entries.filter((entry) => entry.passes),
  };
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
