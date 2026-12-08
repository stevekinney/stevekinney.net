import { normalizeHex } from './color-math';

export const harmonyNames = [
  'analogous',
  'complementary',
  'split-complementary',
  'triadic',
] as const;
export type Harmony = (typeof harmonyNames)[number];

export const semanticColorNames = ['success', 'warning', 'info', 'destructive'] as const;
export type SemanticColorName = (typeof semanticColorNames)[number];

/** The bounds each numeric control accepts. The page's inputs read them too. */
export const configurationLimits = {
  neutralTint: { minimum: 0, maximum: 1 },
  radius: { minimum: 0, maximum: 2 },
  typeBaseSize: { minimum: 0.75, maximum: 1.5 },
  typeRatio: { minimum: 1.067, maximum: 1.5 },
  spacing: { minimum: 0.1, maximum: 0.5 },
} as const;

export type ExtraColorConfiguration =
  { mode: 'off' } | { mode: 'derived' } | { mode: 'hand-picked'; color: string };

export type Configuration = {
  brand: string;
  harmony: Harmony;
  secondary: ExtraColorConfiguration;
  tertiary: ExtraColorConfiguration;
  semanticOverrides: Partial<Record<SemanticColorName, string>>;
  neutralTint: number;
  radius: number;
  fonts: { sans: string; heading: string; mono: string };
  typeScale: { baseSize: number; ratio: number };
  spacing: number;
};

export const defaultFontFamilies = {
  sans: "'Geist Variable', sans-serif",
  heading: "'Geist Variable', sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
} as const;

export const defaultConfiguration: Configuration = {
  brand: '#4338ca',
  harmony: 'analogous',
  secondary: { mode: 'off' },
  tertiary: { mode: 'off' },
  semanticOverrides: {},
  neutralTint: 0.5,
  radius: 0.625,
  fonts: { ...defaultFontFamilies },
  typeScale: { baseSize: 1, ratio: 1.2 },
  spacing: 0.25,
};

export type ConfigurationResult =
  { success: true; configuration: Configuration } | { success: false; message: string };

export class InvalidConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidConfigurationError';
  }
}

/*
 * The checks below are written by hand so the page does not load a schema library before it
 * can draw. Each one records a readable sentence under the path of the value it rejected.
 */

type Issues = string[];
type Limits = { minimum: number; maximum: number };

const report = (issues: Issues, path: string, message: string): void => {
  issues.push(path ? `${path}: ${message}` : message);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads an object with exactly the keys named, reporting any others. */
const readObject = (
  value: unknown,
  path: string,
  keys: readonly string[],
  issues: Issues,
): Record<string, unknown> | null => {
  if (!isRecord(value)) {
    report(issues, path, 'Must be an object.');
    return null;
  }
  const unknown = Object.keys(value).filter((key) => !keys.includes(key));
  if (unknown.length > 0) {
    report(
      issues,
      path,
      `Unrecognized ${unknown.length === 1 ? 'key' : 'keys'}: ${unknown.join(', ')}.`,
    );
  }
  return value;
};

const hexMessage = 'Color must be a hex color such as #4f46e5 (three or six digits).';

const readHex = (value: unknown, path: string, issues: Issues): string => {
  const hex = typeof value === 'string' ? normalizeHex(value) : null;
  if (hex === null) report(issues, path, hexMessage);
  return hex ?? '';
};

const readNumber = (
  value: unknown,
  path: string,
  label: string,
  limits: Limits,
  unit: string,
  issues: Issues,
): number => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < limits.minimum ||
    value > limits.maximum
  ) {
    report(
      issues,
      path,
      `${label} must be a number from ${limits.minimum} to ${limits.maximum}${unit}.`,
    );
    return limits.minimum;
  }
  return value;
};

const hasBalancedParentheses = (value: string): boolean => {
  let depth = 0;
  for (const character of value) {
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
};

const readFontFamily = (value: unknown, path: string, label: string, issues: Issues): string => {
  const family = typeof value === 'string' ? value.trim() : '';
  if (family === '') {
    report(
      issues,
      path,
      `${label} must be a CSS font-family list, such as 'Geist Variable', sans-serif.`,
    );
    return '';
  }
  if (family.length > 200) report(issues, path, `${label} must be 200 characters or fewer.`);
  if (/[;{}<>\\\n\r]/.test(family)) {
    report(issues, path, `${label} cannot contain ; { } < > or a backslash.`);
  }
  if (/['"]/.test(family.replace(/'[^']*'|"[^"]*"/g, ''))) {
    report(issues, path, `${label} has a quote that is never closed.`);
  }
  if (family.includes('/*') || family.includes('*/')) {
    report(issues, path, `${label} cannot contain a CSS comment marker (/* or */).`);
  }
  if (!hasBalancedParentheses(family)) {
    report(issues, path, `${label} has parentheses that do not match.`);
  }
  return family;
};

/** A second or third brand color: left out, derived from the brand by harmony, or picked by hand. */
const readExtraColor = (value: unknown, path: string, issues: Issues): ExtraColorConfiguration => {
  const mode = isRecord(value) ? value.mode : undefined;
  if (mode === 'hand-picked') {
    const extra = readObject(value, path, ['mode', 'color'], issues);
    return { mode, color: readHex(extra?.color, `${path}.color`, issues) };
  }
  if (mode === 'off' || mode === 'derived') {
    readObject(value, path, ['mode'], issues);
    return { mode };
  }
  report(issues, path, 'Mode must be off, derived, or hand-picked.');
  return { mode: 'off' };
};

const readHarmony = (value: unknown, issues: Issues): Harmony => {
  const harmony = harmonyNames.find((name) => name === value);
  if (!harmony) report(issues, 'harmony', `Harmony must be one of ${harmonyNames.join(', ')}.`);
  return harmony ?? 'analogous';
};

const readSemanticOverrides = (
  value: unknown,
  issues: Issues,
): Configuration['semanticOverrides'] => {
  const overrides = readObject(value, 'semanticOverrides', semanticColorNames, issues);
  const result: Configuration['semanticOverrides'] = {};
  for (const name of semanticColorNames) {
    if (overrides?.[name] !== undefined) {
      result[name] = readHex(overrides[name], `semanticOverrides.${name}`, issues);
    }
  }
  return result;
};

const configurationKeys = [
  'brand',
  'harmony',
  'secondary',
  'tertiary',
  'semanticOverrides',
  'neutralTint',
  'radius',
  'fonts',
  'typeScale',
  'spacing',
] as const;

/**
 * Validates untrusted input at the boundary that owns the contract. A failure carries one
 * readable sentence per problem, so no bad value reaches the color math as NaN.
 */
export const parseConfiguration = (input: unknown): ConfigurationResult => {
  const issues: Issues = [];
  const source = readObject(input, '', configurationKeys, issues);
  if (source === null) return { success: false, message: issues.join(' ') };

  const limits = configurationLimits;
  const fonts = readObject(source.fonts, 'fonts', ['sans', 'heading', 'mono'], issues);
  const typeScale = readObject(source.typeScale, 'typeScale', ['baseSize', 'ratio'], issues);
  const configuration: Configuration = {
    brand: readHex(source.brand, 'brand', issues),
    harmony: readHarmony(source.harmony, issues),
    secondary: readExtraColor(source.secondary, 'secondary', issues),
    tertiary: readExtraColor(source.tertiary, 'tertiary', issues),
    semanticOverrides: readSemanticOverrides(source.semanticOverrides, issues),
    neutralTint: readNumber(
      source.neutralTint,
      'neutralTint',
      'Neutral tint',
      limits.neutralTint,
      '',
      issues,
    ),
    radius: readNumber(source.radius, 'radius', 'Radius', limits.radius, ' rem', issues),
    fonts: {
      sans: readFontFamily(fonts?.sans, 'fonts.sans', 'Sans font', issues),
      heading: readFontFamily(fonts?.heading, 'fonts.heading', 'Heading font', issues),
      mono: readFontFamily(fonts?.mono, 'fonts.mono', 'Mono font', issues),
    },
    typeScale: {
      baseSize: readNumber(
        typeScale?.baseSize,
        'typeScale.baseSize',
        'Base size',
        limits.typeBaseSize,
        ' rem',
        issues,
      ),
      ratio: readNumber(
        typeScale?.ratio,
        'typeScale.ratio',
        'Scale ratio',
        limits.typeRatio,
        '',
        issues,
      ),
    },
    spacing: readNumber(source.spacing, 'spacing', 'Spacing base', limits.spacing, ' rem', issues),
  };

  return issues.length > 0
    ? { success: false, message: issues.join(' ') }
    : { success: true, configuration };
};
