import type { Verdict } from '$lib/experiments/verdict';

import type { Theme } from './generate-theme';
import type { ContrastEntry, ThemeMode } from './roles';

const modes: readonly ThemeMode[] = ['light', 'dark'];

const isPrimaryOnBackground = (entry: ContrastEntry): boolean =>
  entry.foreground === 'primary' && entry.background === 'background';

const describePair = (entry: ContrastEntry): string =>
  `${entry.description} measures ${entry.ratio}:1 and needs ${entry.threshold}:1`;

const joinModes = (names: readonly ThemeMode[]): string =>
  names.length === 2 ? 'light and dark mode' : `${names[0]} mode`;

/**
 * Reports required contrast shortfalls and keeps the chosen brand color intact. The primary
 * fill’s edge and decorative borders are also reported.
 */
export const themeVerdict = (theme: Theme): Verdict => {
  const requiredFailures = modes.flatMap((mode) =>
    theme.contrast[mode]
      .filter((entry) => entry.required && !entry.passes)
      .map((entry) => ({ mode, entry })),
  );

  if (requiredFailures.length > 0) {
    const count = requiredFailures.length;

    return {
      headline: `${count} required contrast ${count === 1 ? 'pair fails' : 'pairs fail'}.`,
      tone: 'problem',
      detail: 'Text or controls built from these colors will be hard to read.',
      steps: [
        ...requiredFailures
          .slice(0, 3)
          .map(({ mode, entry }) => `In ${mode} mode, ${describePair(entry)}.`),
        'Change the brand color or a semantic color, then check the contrast report below.',
      ],
    };
  }

  const paleModes = modes.filter((mode) =>
    theme.contrast[mode].some((entry) => isPrimaryOnBackground(entry) && !entry.passes),
  );

  if (paleModes.length > 0) {
    const entry = theme.contrast[paleModes[0]].find(isPrimaryOnBackground);

    return {
      headline: `Primary buttons will not stand out from the page in ${joinModes(paleModes)}.`,
      tone: 'caution',
      detail: entry
        ? `The brand color is ${entry.ratio}:1 against the background in ${paleModes[0]} mode and needs ${entry.threshold}:1. The generator keeps your brand color exact instead of moving it.`
        : undefined,
      steps: [
        'Pick a darker brand color. Every other required pair already passes.',
        'Or keep it and use the brand color for accents, not for primary buttons.',
      ],
    };
  }

  const linkFailing = modes.some((mode) =>
    theme.contrast[mode].some(
      (entry) => entry.description === 'Nova link button text on the page' && !entry.passes,
    ),
  );

  return {
    headline: 'Every required contrast check passes in light and dark mode.',
    tone: 'good',
    detail: linkFailing
      ? 'Choose a higher-contrast text color for link-style buttons.'
      : 'Decorative borders are advisory. The report measures both unrounded sRGB and exported hex.',
    steps: ['Download `app.css` or the token files under Files.'],
  };
};
