import { colorFromOklch, colorToHex, formatHex, normalizeHex, normalizeHue } from './color-math';
import type { Configuration } from './configuration';

/** The settings a pasted block can carry. Anything not found stays as the page has it. */
export type ThemeInputPatch = {
  brand?: string;
  /** Extra brand colors, set by hand, when the paste is a list of hex colors. */
  secondary?: string;
  tertiary?: string;
  destructive?: string;
  /** In rem. */
  radius?: number;
};

export type ThemeInputResult =
  { ok: true; patch: ThemeInputPatch; found: string[] } | { ok: false; message: string };

const unreadable =
  'Nothing in that could be read. Paste a `:root` block with `--primary`, or a list of hex colors such as `#0d9488`.';

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const parseNumber = (text: string): number | null => {
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

const hslToHex = (hue: number, saturation: number, lightness: number): string => {
  const s = clamp(saturation, 0, 100) / 100;
  const l = clamp(lightness, 0, 100) / 100;
  const h = normalizeHue(hue);
  const amount = s * Math.min(l, 1 - l);
  const channel = (offset: number): number => {
    const k = (offset + h / 30) % 12;
    return l - amount * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };

  return formatHex({
    red: Math.round(channel(0) * 255),
    green: Math.round(channel(8) * 255),
    blue: Math.round(channel(4) * 255),
  });
};

const channelValue = (text: string): number | null => {
  const percent = text.endsWith('%');
  const value = parseNumber(percent ? text.slice(0, -1) : text);
  if (value === null) return null;

  return Math.round(clamp(percent ? (value / 100) * 255 : value, 0, 255));
};

/**
 * Reads one CSS color value into a hex color, or returns null. It accepts hex, `oklch()`,
 * `rgb()`, `hsl()`, and the bare `H S% L%` triple that older shadcn themes use.
 */
export const parseColorValue = (input: string): string | null => {
  const value = input.trim().replace(/\s*!important$/i, '');

  const hex = normalizeHex(value);
  if (hex) return hex;

  const functional = /^(oklch|rgba?|hsla?)\(\s*([^)]*)\)$/i.exec(value);
  const kind = functional?.[1].toLowerCase();
  const body = functional ? functional[2] : value;
  // Drop an alpha channel, then split on commas or spaces.
  const parts = body
    .split('/')[0]
    .split(/[\s,]+/)
    .filter((part) => part !== '');

  if (kind === 'oklch' && parts.length >= 3) {
    const lightnessText = parts[0];
    const lightnessNumber = parseNumber(
      lightnessText.endsWith('%') ? lightnessText.slice(0, -1) : lightnessText,
    );
    const lightness =
      lightnessNumber === null
        ? null
        : lightnessText.endsWith('%')
          ? lightnessNumber / 100
          : lightnessNumber;
    const chroma = parseNumber(parts[1]);
    const hue = parseNumber(parts[2].replace(/deg$/i, ''));
    if (lightness === null || chroma === null || hue === null) return null;

    return colorToHex(
      colorFromOklch({ l: clamp(lightness, 0, 1), c: Math.max(0, chroma), h: hue }),
    );
  }

  if ((kind === 'rgb' || kind === 'rgba') && parts.length >= 3) {
    const [red, green, blue] = parts.slice(0, 3).map(channelValue);
    if (red === null || green === null || blue === null) return null;

    return formatHex({ red, green, blue });
  }

  if (
    (kind === 'hsl' || kind === 'hsla' || (kind === undefined && parts.length === 3)) &&
    parts.length >= 3
  ) {
    const hue = parseNumber(parts[0].replace(/deg$/i, ''));
    const saturation = parseNumber(parts[1].replace(/%$/, ''));
    const lightness = parseNumber(parts[2].replace(/%$/, ''));
    if (hue === null || saturation === null || lightness === null) return null;

    return hslToHex(hue, saturation, lightness);
  }

  return null;
};

const parseRadius = (input: string): number | null => {
  const match = /^(-?\d*\.?\d+)\s*(rem|px)?$/i.exec(input.trim());
  if (!match) return null;
  const value = Number(match[1]);

  return match[2]?.toLowerCase() === 'px' ? value / 16 : value;
};

/**
 * The paste with its CSS comments taken out, so a value someone commented out is never read. A
 * comment that is never closed runs to the end, as it does in a stylesheet.
 */
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');

/** The first value a custom property is given, so a `:root` block beats the `.dark` that follows. */
const declarations = (text: string): Map<string, string> => {
  const found = new Map<string, string>();
  for (const match of text.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) {
    if (!found.has(match[1])) found.set(match[1], match[2].trim());
  }

  return found;
};

/**
 * Turns pasted material into settings. A block of CSS custom properties, such as a shadcn
 * `:root`, supplies `--primary` as the brand color, plus `--destructive` and `--radius` when
 * they are there. Anything else is read as a list of hex colors: the first is the brand color,
 * and the next two become the second and third brand colors.
 */
export const parseThemeInput = (text: string): ThemeInputResult => {
  if (text.trim() === '') return { ok: false, message: unreadable };

  const patch: ThemeInputPatch = {};
  const found: string[] = [];
  const source = withoutComments(text);
  const variables = declarations(source);

  const primary = variables.get('--primary');
  if (primary !== undefined) {
    const hex = parseColorValue(primary);
    if (!hex) {
      return {
        ok: false,
        message: `\`--primary\` is “${primary}”, which is not a color the generator reads. Use hex, \`oklch()\`, \`rgb()\`, or \`hsl()\`.`,
      };
    }
    patch.brand = hex;
    found.push('--primary');

    const destructive = variables.get('--destructive');
    const destructiveHex = destructive === undefined ? null : parseColorValue(destructive);
    if (destructiveHex) {
      patch.destructive = destructiveHex;
      found.push('--destructive');
    }

    const radius = variables.get('--radius');
    const radiusRem = radius === undefined ? null : parseRadius(radius);
    if (radiusRem !== null) {
      patch.radius = radiusRem;
      found.push('--radius');
    }

    return { ok: true, patch, found };
  }

  if (variables.size > 0) {
    return {
      ok: false,
      message: 'That block has no `--primary`. Add one, or paste a plain list of hex colors.',
    };
  }

  // Three-digit hex is read only when the paste is nothing but colors, so prose such as
  // "issue #123" is not taken for one.
  const onlyColors = /^[\s,;]*(#[0-9a-f]{3}(?:[0-9a-f]{3})?\b[\s,;]*)+$/i.test(source);
  const hexPattern = onlyColors
    ? /(?<![\w&#])#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi
    : /(?<![\w&#])#[0-9a-f]{6}\b/gi;
  const hexes: string[] = [];
  for (const match of source.matchAll(hexPattern)) {
    const hex = normalizeHex(match[0]);
    if (hex && !hexes.includes(hex)) hexes.push(hex);
  }
  if (hexes.length === 0) return { ok: false, message: unreadable };

  patch.brand = hexes[0];
  found.push('brand color');
  if (hexes[1]) {
    patch.secondary = hexes[1];
    found.push('second brand color');
  }
  if (hexes[2]) {
    patch.tertiary = hexes[2];
    found.push('third brand color');
  }

  return { ok: true, patch, found };
};

/** Lays a patch over a configuration, leaving everything the paste did not mention alone. */
export const applyThemeInput = (
  configuration: Configuration,
  patch: ThemeInputPatch,
): Configuration => ({
  ...configuration,
  ...(patch.brand ? { brand: patch.brand } : {}),
  ...(patch.secondary ? { secondary: { mode: 'hand-picked', color: patch.secondary } } : {}),
  ...(patch.tertiary ? { tertiary: { mode: 'hand-picked', color: patch.tertiary } } : {}),
  ...(patch.destructive
    ? { semanticOverrides: { ...configuration.semanticOverrides, destructive: patch.destructive } }
    : {}),
  ...(patch.radius === undefined ? {} : { radius: patch.radius }),
});

/** One sentence saying what a paste set. */
export const describeThemeInput = (found: readonly string[]): string =>
  `Applied ${found.join(', ')} from what you pasted.`;
