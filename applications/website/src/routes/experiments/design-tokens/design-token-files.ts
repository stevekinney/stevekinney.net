import { colorToHex } from './color-math';
import type { Color } from './color-math';
import type { Theme } from './generate-theme';
import { fontFamilyNames, radiusMultipliers } from './non-color-tokens';
import { roleDescriptions, roleNames } from './roles';
import type { Role, ThemeMode } from './roles';
import { scaleEntries } from './scales';
import type { Scale } from './scales';

/** A Design Tokens Community Group document, format module 2025.10. */
export type DesignTokensDocument = Record<string, unknown>;

export const designTokensSchemaUrl = 'https://www.designtokens.org/schemas/2025.10/format.json';
export const resolverSchemaUrl = 'https://www.designtokens.org/schemas/2025.10/resolver.json';

export const designTokenFileNames = {
  primitives: 'primitives.tokens.json',
  light: 'light.tokens.json',
  dark: 'dark.tokens.json',
  resolver: 'theme.resolver.json',
  combined: 'theme.tokens.json',
} as const;

export type DesignTokenDocuments = {
  primitives: DesignTokensDocument;
  light: DesignTokensDocument;
  dark: DesignTokensDocument;
  resolver: DesignTokensDocument;
  combined: DesignTokensDocument;
};

export type DesignTokenFile = { fileName: string; content: string };

const colorValue = (color: Color): Record<string, unknown> => ({
  colorSpace: 'oklch',
  components: [color.l, color.c, color.h],
  ...(color.alpha < 1 ? { alpha: color.alpha } : {}),
  hex: colorToHex(color),
});

const rem = (value: number): { value: number; unit: 'rem' } => ({ value, unit: 'rem' });

const scaleGroup = (scale: Scale, theme: Theme): Record<string, unknown> => {
  const group: Record<string, unknown> = {};
  if (scale.name === 'brand') {
    group.$description = `Brand scale. Step ${scale.seedStep} is the brand color exactly as typed (${theme.brand.hex}).`;
  } else if (scale.seedStep) {
    group.$description = `Scale built around a chosen color, which is step ${scale.seedStep} exactly.`;
  }
  for (const { step, color } of scaleEntries(scale)) {
    group[step] = { $value: colorValue(color) };
  }
  return group;
};

const primitiveGroups = (theme: Theme): Record<string, unknown> => {
  const color: Record<string, unknown> = { $type: 'color' };
  for (const scale of theme.scaleList) color[scale.name] = scaleGroup(scale, theme);

  const radius: Record<string, unknown> = {
    $type: 'dimension',
    $description: 'Base corner radius feeds shadcn’s --radius; the steps are multiples of it.',
    base: { $value: rem(theme.nonColor.radius.base) },
  };
  for (const [name, size] of Object.entries(theme.nonColor.radius.steps)) {
    radius[name] = {
      $value: rem(size),
      $description: `${radiusMultipliers[name as keyof typeof radiusMultipliers]} × base`,
    };
  }

  const fonts = theme.nonColor.fonts;
  const size: Record<string, unknown> = { $type: 'dimension' };
  const lineHeight: Record<string, unknown> = { $type: 'number' };
  for (const step of theme.nonColor.typeScale) {
    size[step.name] = { $value: rem(step.size) };
    lineHeight[step.name] = { $value: step.lineHeight };
  }

  return {
    color,
    radius,
    font: {
      $type: 'fontFamily',
      sans: { $value: fontFamilyNames(fonts.sans) },
      heading: { $value: fontFamilyNames(fonts.heading) },
      mono: { $value: fontFamilyNames(fonts.mono) },
    },
    text: {
      $description:
        'Type scale: sizes in rem and unitless line-height multipliers, one per Tailwind --text-* name.',
      size,
      'line-height': lineHeight,
    },
    spacing: {
      $type: 'dimension',
      $description: 'Tailwind’s bare --spacing: every spacing utility is a multiple of it.',
      base: { $value: rem(theme.nonColor.spacing.base) },
    },
  };
};

const roleToken = (role: Role): Record<string, unknown> => ({
  $value: role.reference
    ? `{color.${role.reference.scale}.${role.reference.step}}`
    : colorValue(role.color),
  $description: roleDescriptions[role.name],
});

const roleGroup = (theme: Theme, mode: ThemeMode): Record<string, unknown> => {
  const group: Record<string, unknown> = { $type: 'color' };
  for (const name of roleNames) group[name] = roleToken(theme.roles[mode][name]);
  return group;
};

const modeDocument = (theme: Theme, mode: ThemeMode): DesignTokensDocument => ({
  $schema: designTokensSchemaUrl,
  $description: `${mode === 'light' ? 'Light' : 'Dark'} mode roles. A role that is exactly a scale step aliases it; the rest are literal values. Resolve together with ${designTokenFileNames.primitives}.`,
  role: roleGroup(theme, mode),
});

const modeDescription = (mode: ThemeMode): string =>
  `${mode === 'light' ? 'Light' : 'Dark'} mode. This group is a mode, not a token namespace: in the four-file set it is its own file, and ${designTokenFileNames.resolver} is the spec’s way to choose between modes. They sit side by side here only so the whole theme fits in one file.`;

const resolverDocument = (): DesignTokensDocument => ({
  $schema: resolverSchemaUrl,
  version: '2025.10',
  name: 'Theme',
  description:
    'Primitives (scales, radius, type, spacing) plus one theme mode, light or dark. Light is the default.',
  sets: {
    primitives: {
      description: 'Scales, radius, fonts, type scale, and spacing. Shared by both modes.',
      sources: [{ $ref: designTokenFileNames.primitives }],
    },
  },
  modifiers: {
    theme: {
      description: 'Semantic color roles for one mode.',
      contexts: {
        light: [{ $ref: designTokenFileNames.light }],
        dark: [{ $ref: designTokenFileNames.dark }],
      },
      default: 'light',
    },
  },
  resolutionOrder: [{ $ref: '#/sets/primitives' }, { $ref: '#/modifiers/theme' }],
});

export const generateDesignTokenDocuments = (theme: Theme): DesignTokenDocuments => {
  const groups = primitiveGroups(theme);
  return {
    primitives: {
      $schema: designTokensSchemaUrl,
      $description:
        'Primitive tokens: color scales (the brand scale holds the brand color exactly), radius, fonts, type scale, and spacing.',
      ...groups,
    },
    light: modeDocument(theme, 'light'),
    dark: modeDocument(theme, 'dark'),
    resolver: resolverDocument(),
    combined: {
      $schema: designTokensSchemaUrl,
      $description:
        'One file with everything: the primitives, then the light and dark roles. Role tokens alias primitives by path, such as {color.neutral.100}.',
      ...groups,
      light: { $description: modeDescription('light'), role: roleGroup(theme, 'light') },
      dark: { $description: modeDescription('dark'), role: roleGroup(theme, 'dark') },
    },
  };
};

export const serializeDocument = (document: DesignTokensDocument): string =>
  `${JSON.stringify(document, null, 2)}\n`;

/** The five files by name, serialized and ready to copy or download. */
export const generateDesignTokenFiles = (theme: Theme): DesignTokenFile[] => {
  const documents = generateDesignTokenDocuments(theme);
  return [
    { fileName: designTokenFileNames.primitives, content: serializeDocument(documents.primitives) },
    { fileName: designTokenFileNames.light, content: serializeDocument(documents.light) },
    { fileName: designTokenFileNames.dark, content: serializeDocument(documents.dark) },
    { fileName: designTokenFileNames.resolver, content: serializeDocument(documents.resolver) },
    { fileName: designTokenFileNames.combined, content: serializeDocument(documents.combined) },
  ];
};
