/** The keywords every browser maps to some installed font, so they are always there. */
const genericFamilies = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
]);

const isGeneric = (family: string): boolean => genericFamilies.has(family.toLowerCase());

/** The family names in a CSS `font-family` list, in order and without their quotes. */
export const familyNames = (list: string): string[] =>
  list
    .split(',')
    .map((name) => name.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter((name) => name.length > 0);

export type FontFallback = {
  /** The first-choice family the device lacks. */
  family: string;
  /** The family the browser draws in its place. */
  shown: string;
};

/**
 * The first-choice fonts this device cannot draw, each with the family that shows instead. A list
 * that starts with a generic keyword, or with a font the device has, reports nothing.
 */
export const fontFallbacks = (
  lists: readonly string[],
  isAvailable: (family: string) => boolean,
): FontFallback[] => {
  const fallbacks = new Map<string, FontFallback>();

  for (const list of lists) {
    const [first, ...rest] = familyNames(list);
    if (first === undefined || isGeneric(first) || isAvailable(first)) continue;

    const shown =
      rest.find((name) => isGeneric(name) || isAvailable(name)) ?? 'the browser’s default font';
    fallbacks.set(`${first}\n${shown}`, { family: first, shown });
  }

  return [...fallbacks.values()];
};

/**
 * Whether the browser can draw a family. It measures one string in the family backed by each of
 * two generic fonts; a family that is missing measures the same as both generics alone.
 * `document.fonts.check` cannot answer this: it reports true for a family it has never heard of.
 */
export const familyIsAvailable = (family: string, context: CanvasRenderingContext2D): boolean => {
  const sample = 'mmmmmmmmmmlli10OQ@#';
  const width = (font: string): number => {
    context.font = `72px ${font}`;

    return context.measureText(sample).width;
  };
  const quoted = `"${family.replace(/["\\]/g, '\\$&')}"`;

  return ['monospace', 'serif'].some(
    (generic) => width(`${quoted}, ${generic}`) !== width(generic),
  );
};
