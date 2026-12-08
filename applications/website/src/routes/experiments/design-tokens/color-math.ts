// Color math with no dependencies: hex parsing, sRGB, OKLab, OKLCH, gamut mapping, WCAG contrast.
// The OKLab matrices are Björn Ottosson's published ones.

export type Rgb255 = { red: number; green: number; blue: number };
export type LinearRgb = { red: number; green: number; blue: number };
export type Oklab = { l: number; a: number; b: number };
export type Oklch = { l: number; c: number; h: number };

/**
 * A color as the generator stores it: OKLCH, already rounded to the precision it is printed at
 * and already inside the sRGB gamut. Every conversion and every contrast measurement starts from
 * this value, so what is measured is what is printed.
 */
export type Color = { l: number; c: number; h: number; alpha: number };

/** How far past [0, 1] a linear channel may stray and still count as inside the sRGB gamut. */
export const gamutTolerance = 1e-6;

const lightnessDecimals = 4;
const chromaDecimals = 4;
const hueDecimals = 2;

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const floorTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.floor(value * factor + 1e-9) / factor;
};

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

export const normalizeHue = (hue: number): number => ((hue % 360) + 360) % 360;

const hexPattern = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parses `#rgb` or `#rrggbb` (the `#` is optional). Returns null for anything else. */
export const parseHex = (input: string): Rgb255 | null => {
  const match = hexPattern.exec(input.trim());
  if (!match) return null;
  const digits =
    match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  return {
    red: Number.parseInt(digits.slice(0, 2), 16),
    green: Number.parseInt(digits.slice(2, 4), 16),
    blue: Number.parseInt(digits.slice(4, 6), 16),
  };
};

const toHexByte = (value: number): string =>
  clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0');

export const formatHex = ({ red, green, blue }: Rgb255): string =>
  `#${toHexByte(red)}${toHexByte(green)}${toHexByte(blue)}`;

/** Lowercase six-digit hex, or null when the input is not a hex color. */
export const normalizeHex = (input: string): string | null => {
  const rgb = parseHex(input);
  return rgb ? formatHex(rgb) : null;
};

export const srgbToLinear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

export const linearToSrgb = (channel: number): number =>
  channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;

export const rgb255ToLinear = ({ red, green, blue }: Rgb255): LinearRgb => ({
  red: srgbToLinear(red / 255),
  green: srgbToLinear(green / 255),
  blue: srgbToLinear(blue / 255),
});

export const linearRgbToOklab = ({ red, green, blue }: LinearRgb): Oklab => {
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return {
    l: 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    a: 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    b: 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  };
};

export const oklabToLinearRgb = ({ l, a, b }: Oklab): LinearRgb => {
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    red: 4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    green: -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    blue: -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  };
};

export const oklabToOklch = ({ l, a, b }: Oklab): Oklch => ({
  l,
  c: Math.hypot(a, b),
  h: normalizeHue((Math.atan2(b, a) * 180) / Math.PI),
});

export const oklchToOklab = ({ l, c, h }: Oklch): Oklab => {
  const radians = (h * Math.PI) / 180;
  return { l, a: c * Math.cos(radians), b: c * Math.sin(radians) };
};

export const oklchToLinearRgb = (color: Oklch): LinearRgb => oklabToLinearRgb(oklchToOklab(color));

export const linearRgbToOklch = (rgb: LinearRgb): Oklch => oklabToOklch(linearRgbToOklab(rgb));

/** Converts hex to unrounded OKLCH. Returns null for input that is not a hex color. */
export const hexToOklch = (hex: string): Oklch | null => {
  const rgb = parseHex(hex);
  return rgb ? linearRgbToOklch(rgb255ToLinear(rgb)) : null;
};

export const isLinearRgbInGamut = ({ red, green, blue }: LinearRgb): boolean =>
  [red, green, blue].every(
    (channel) => channel >= -gamutTolerance && channel <= 1 + gamutTolerance,
  );

export const isOklchInGamut = (color: Oklch): boolean =>
  isLinearRgbInGamut(oklchToLinearRgb(color));

const binarySearchIterations = 40;

/**
 * Maps a color into sRGB by reducing chroma at constant lightness and hue. Lightness at or past
 * the ends of the range has no chroma to keep and collapses to white or black.
 */
export const gamutMapOklch = (color: Oklch): Oklch => {
  const l = clamp(color.l, 0, 1);
  const hue = normalizeHue(color.h);
  const chroma = Math.max(0, color.c);
  if (l <= 0) return { l: 0, c: 0, h: 0 };
  if (l >= 1) return { l: 1, c: 0, h: 0 };
  if (isOklchInGamut({ l, c: chroma, h: hue })) return { l, c: chroma, h: hue };

  let low = 0;
  let high = chroma;
  for (let iteration = 0; iteration < binarySearchIterations; iteration += 1) {
    const middle = (low + high) / 2;
    if (isOklchInGamut({ l, c: middle, h: hue })) low = middle;
    else high = middle;
  }
  return { l, c: low, h: hue };
};

type Precision = { lightness: number; chroma: number; hue: number };

const standardPrecision: Precision = {
  lightness: lightnessDecimals,
  chroma: chromaDecimals,
  hue: hueDecimals,
};

/**
 * Builds a stored color: lightness and hue are rounded first, chroma is gamut-mapped at those
 * rounded values and floored, so the printed color is guaranteed to be inside sRGB.
 */
export const createColor = (l: number, c: number, h: number, alpha = 1): Color => {
  const lightness = clamp(roundTo(l, lightnessDecimals), 0, 1);
  const wrappedHue = roundTo(normalizeHue(h), hueDecimals);
  const hue = wrappedHue >= 360 ? 0 : wrappedHue;
  const mapped = gamutMapOklch({ l: lightness, c, h: hue });
  const chroma = floorTo(mapped.c, chromaDecimals);
  return {
    l: lightness,
    c: chroma,
    h: chroma === 0 ? 0 : hue,
    alpha: clamp(roundTo(alpha, 4), 0, 1),
  };
};

export const colorFromOklch = (oklch: Oklch, alpha = 1): Color =>
  createColor(oklch.l, oklch.c, oklch.h, alpha);

const nearestColor = (oklch: Oklch, precision: Precision): Color => {
  const l = clamp(roundTo(oklch.l, precision.lightness), 0, 1);
  const c = Math.max(0, roundTo(oklch.c, precision.chroma));
  const wrappedHue = roundTo(normalizeHue(oklch.h), precision.hue);
  const h = c === 0 || wrappedHue >= 360 ? 0 : wrappedHue;
  return { l, c, h, alpha: 1 };
};

const exactPrecisions: readonly Precision[] = [
  standardPrecision,
  { lightness: 5, chroma: 5, hue: 3 },
  { lightness: 6, chroma: 6, hue: 4 },
  { lightness: 7, chroma: 7, hue: 5 },
];

/**
 * Converts a typed hex to a stored color whose printed `oklch()` form converts back to exactly
 * that hex. Rounding to the usual four decimals can move a channel near zero by one step, so
 * when it does, the color keeps more decimals until it round-trips.
 */
export const colorFromHex = (hex: string): Color | null => {
  const oklch = hexToOklch(hex);
  const normalized = normalizeHex(hex);
  if (!oklch || !normalized) return null;
  let candidate = nearestColor(oklch, standardPrecision);
  for (const precision of exactPrecisions) {
    candidate = nearestColor(oklch, precision);
    if (colorToHex(candidate) === normalized) return candidate;
  }
  return candidate;
};

export const colorToRgb255 = (color: Color): Rgb255 => {
  const linear = oklchToLinearRgb(color);
  const encode = (channel: number): number =>
    Math.round(clamp(linearToSrgb(clamp(channel, 0, 1)), 0, 1) * 255);
  return { red: encode(linear.red), green: encode(linear.green), blue: encode(linear.blue) };
};

/** The six-digit hex of a color's opaque form. Alpha is not part of it. */
export const colorToHex = (color: Color): string => formatHex(colorToRgb255(color));

/** Rounds to a fixed number of decimals and drops trailing zeros: `0.5000` is `0.5`. */
/** Hex of raw OKLCH components, clamped into sRGB. */
export const oklchToHex = (oklch: Oklch): string => colorToHex({ ...oklch, alpha: 1 });

export const formatNumber = (value: number, decimals: number): string => {
  const rounded = Number(value.toFixed(decimals));
  return (Object.is(rounded, -0) ? 0 : rounded).toString();
};

// Stored colors carry at most seven decimals, so printing seven prints exactly what is stored.
const printedDecimals = 7;

/** The CSS form: `oklch(0.628 0.2577 29.23)`, with `/ 10%` appended for partial alpha. */
export const formatOklch = (color: Color): string => {
  const body = `${formatNumber(color.l, printedDecimals)} ${formatNumber(color.c, printedDecimals)} ${formatNumber(color.h, printedDecimals)}`;
  return color.alpha < 1
    ? `oklch(${body} / ${formatNumber(color.alpha * 100, 2)}%)`
    : `oklch(${body})`;
};

/** WCAG 2 relative luminance of sRGB channels on a 0–255 scale. */
export const relativeLuminance = (rgb: Rgb255): number => {
  const linear = rgb255ToLinear(rgb);
  return 0.2126 * linear.red + 0.7152 * linear.green + 0.0722 * linear.blue;
};

export const contrastRatioOfRgb = (first: Rgb255, second: Rgb255): number => {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
};

/** Lays a color over an opaque backdrop, in sRGB, and returns the resulting 8-bit color. */
export const compositeOver = (top: Color, backdrop: Color): Rgb255 => {
  const topRgb = colorToRgb255(top);
  if (top.alpha >= 1) return topRgb;
  const backdropRgb = colorToRgb255(backdrop);
  const blend = (above: number, below: number): number =>
    Math.round(above * top.alpha + below * (1 - top.alpha));
  return {
    red: blend(topRgb.red, backdropRgb.red),
    green: blend(topRgb.green, backdropRgb.green),
    blue: blend(topRgb.blue, backdropRgb.blue),
  };
};

/**
 * WCAG 2 contrast ratio between two colors as they render: measured on their 8-bit sRGB values,
 * with a translucent `foreground` first laid over `background`.
 */
export const contrastRatio = (foreground: Color, background: Color): number =>
  contrastRatioOfRgb(compositeOver(foreground, background), colorToRgb255(background));

const unroundedRgb = (color: Color): Rgb255 => {
  const { red, green, blue } = oklchToLinearRgb(color);
  const channel = (value: number): number => linearToSrgb(clamp(value, 0, 1)) * 255;
  return { red: channel(red), green: channel(green), blue: channel(blue) };
};

const blendRgb = (top: Rgb255, backdrop: Rgb255, alpha: number): Rgb255 => ({
  red: top.red * alpha + backdrop.red * (1 - alpha),
  green: top.green * alpha + backdrop.green * (1 - alpha),
  blue: top.blue * alpha + backdrop.blue * (1 - alpha),
});

const roundRgb = ({ red, green, blue }: Rgb255): Rgb255 => ({
  red: Math.round(red),
  green: Math.round(green),
  blue: Math.round(blue),
});

/** Use the lower contrast across the exported 8-bit values and high-precision sRGB. */
export const minimumContrastRatio = (
  foreground: Color,
  background: Color,
  backdrop?: Color,
): number => {
  const measure = (rgb: (color: Color) => Rgb255, round: (value: Rgb255) => Rgb255): number => {
    const base = rgb(background);
    const surface = backdrop ? round(blendRgb(base, rgb(backdrop), background.alpha)) : base;
    const text = round(blendRgb(rgb(foreground), surface, foreground.alpha));
    return contrastRatioOfRgb(text, surface);
  };

  return Math.min(
    measure(colorToRgb255, roundRgb),
    measure(unroundedRgb, (value) => value),
  );
};

/** CSS color-mix in OKLCH uses the shorter hue arc. */
export const mixOklch = (base: Color, other: Color, weight: number): Color => {
  const startHue = base.c === 0 ? other.h : base.h;
  const endHue = other.c === 0 ? startHue : other.h;
  const delta = normalizeHue(endHue - startHue + 180) - 180;
  return {
    ...gamutMapOklch({
      l: base.l + (other.l - base.l) * weight,
      c: base.c + (other.c - base.c) * weight,
      h: normalizeHue(startHue + delta * weight),
    }),
    alpha: 1,
  };
};
