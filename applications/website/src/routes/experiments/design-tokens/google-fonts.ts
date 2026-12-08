import type { Configuration } from './configuration';
import { fontFamilyNames } from './non-color-tokens';

export const googleFonts = [
  { family: 'Inter', fallback: 'sans-serif', weights: '100..900' },
  { family: 'Space Grotesk', fallback: 'sans-serif', weights: '300..700' },
  { family: 'Source Serif 4', fallback: 'serif', weights: '200..900' },
  { family: 'JetBrains Mono', fallback: 'monospace', weights: '100..800' },
] as const;

export const googleFontsStylesheet = (fonts: Configuration['fonts']): string | null => {
  const families = new Set(
    Object.values(fonts)
      .flatMap(fontFamilyNames)
      .map((family) => family.toLowerCase()),
  );
  const selected = googleFonts.filter(({ family }) => families.has(family.toLowerCase()));
  if (selected.length === 0) return null;

  const parameters = selected.map(
    ({ family, weights }) => `family=${family.replaceAll(' ', '+')}:wght@${weights}`,
  );
  return `https://fonts.googleapis.com/css2?${parameters.join('&')}&display=swap`;
};
