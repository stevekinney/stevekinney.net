import { z } from 'zod';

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

const hexMessage = 'must be a hex color such as #4f46e5 (three or six digits).';

const hexSchema = z
  .string({ error: `Color ${hexMessage}` })
  .refine((value) => normalizeHex(value) !== null, { error: `Color ${hexMessage}` })
  .transform((value) => normalizeHex(value) ?? value);

const boundedNumber = (
  label: string,
  limits: { minimum: number; maximum: number },
  unit = '',
): z.ZodNumber => {
  const message = `${label} must be a number from ${limits.minimum} to ${limits.maximum}${unit}.`;
  return z
    .number({ error: message })
    .min(limits.minimum, { error: message })
    .max(limits.maximum, { error: message });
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

const fontFamilySchema = (label: string): z.ZodString => {
  const message = `${label} must be a CSS font-family list, such as 'Geist Variable', sans-serif.`;
  return z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(200, { error: `${label} must be 200 characters or fewer.` })
    .refine((value) => !/[;{}<>\\\n\r]/.test(value), {
      error: `${label} cannot contain ; { } < > or a backslash.`,
    })
    .refine((value) => !/['"]/.test(value.replace(/'[^']*'|"[^"]*"/g, '')), {
      error: `${label} has a quote that is never closed.`,
    })
    .refine((value) => !value.includes('/*') && !value.includes('*/'), {
      error: `${label} cannot contain a CSS comment marker (/* or */).`,
    })
    .refine((value) => hasBalancedParentheses(value), {
      error: `${label} has parentheses that do not match.`,
    });
};

/** A second or third brand color: left out, derived from the brand by harmony, or picked by hand. */
const extraColorSchema = z.discriminatedUnion(
  'mode',
  [
    z.strictObject({ mode: z.literal('off') }),
    z.strictObject({ mode: z.literal('derived') }),
    z.strictObject({ mode: z.literal('hand-picked'), color: hexSchema }),
  ],
  { error: 'Mode must be off, derived, or hand-picked.' },
);

export const ConfigurationSchema = z.strictObject({
  brand: hexSchema,
  harmony: z.enum(harmonyNames, {
    error: `Harmony must be one of ${harmonyNames.join(', ')}.`,
  }),
  secondary: extraColorSchema,
  tertiary: extraColorSchema,
  semanticOverrides: z.strictObject({
    success: hexSchema.optional(),
    warning: hexSchema.optional(),
    info: hexSchema.optional(),
    destructive: hexSchema.optional(),
  }),
  neutralTint: boundedNumber('Neutral tint', configurationLimits.neutralTint),
  radius: boundedNumber('Radius', configurationLimits.radius, ' rem'),
  fonts: z.strictObject({
    sans: fontFamilySchema('Sans font'),
    heading: fontFamilySchema('Heading font'),
    mono: fontFamilySchema('Mono font'),
  }),
  typeScale: z.strictObject({
    baseSize: boundedNumber('Base size', configurationLimits.typeBaseSize, ' rem'),
    ratio: boundedNumber('Scale ratio', configurationLimits.typeRatio),
  }),
  spacing: boundedNumber('Spacing base', configurationLimits.spacing, ' rem'),
});

export type Configuration = z.output<typeof ConfigurationSchema>;
export type ExtraColorConfiguration = Configuration['secondary'];

export const defaultFontFamilies = {
  sans: "'Geist Variable', sans-serif",
  heading: "'Geist Variable', sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
} as const;

export const defaultConfiguration: Configuration = {
  brand: '#4f46e5',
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

const describeIssuePath = (path: readonly PropertyKey[]): string =>
  path.map((segment) => String(segment)).join('.');

/**
 * Validates untrusted input at the boundary that owns the contract. A failure carries one
 * readable sentence per problem, so no bad value reaches the color math as NaN.
 */
export const parseConfiguration = (input: unknown): ConfigurationResult => {
  const result = ConfigurationSchema.safeParse(input);
  if (result.success) return { success: true, configuration: result.data };
  const message = result.error.issues
    .map((issue) =>
      issue.path.length > 0 ? `${describeIssuePath(issue.path)}: ${issue.message}` : issue.message,
    )
    .join(' ');
  return { success: false, message };
};
