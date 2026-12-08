import type { Verdict } from '$lib/experiments/verdict';

import type { Theme } from './generate-theme';
import type { ContrastEntry, ThemeMode } from './roles';

const modes: readonly ThemeMode[] = ['light', 'dark'];

const isPrimaryOnBackground = (entry: ContrastEntry): boolean =>
  entry.foreground === 'primary' && entry.background === 'background';

const describePair = (entry: ContrastEntry): string =>
  `${entry.foreground} on ${entry.background} is ${entry.ratio}:1 and needs ${entry.threshold}:1`;

const joinModes = (names: readonly ThemeMode[]): string =>
  names.length === 2 ? 'light and dark mode' : `${names[0]} mode`;

/**
 * The plain answer for a theme: does it pass, and what to change when it does not. Every required
 * pair is held to its threshold by the generator, so what can fail in practice is a brand color
 * too pale to stand out as a primary fill. Borders and inputs are advisory and quiet on purpose,
 * so they never change the headline.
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

  const advisoryFalling = modes.some((mode) =>
    theme.contrast[mode].some((entry) => !entry.required && !entry.passes),
  );

  return {
    headline: 'Every required contrast check passes in light and dark mode.',
    tone: 'good',
    // The headline says "passes", so this must not say anything "falls short" beside it. Borders
    // and inputs are advisory: the report measures them and the generator does not hold them.
    detail: advisoryFalling
      ? 'Borders and inputs are advisory, and they stay quiet the way shadcn draws them.'
      : undefined,
    steps: ['Download app.css or the token files under Files.'],
  };
};
