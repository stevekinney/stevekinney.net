import { z } from 'zod';

import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { colorToHex, normalizeHex } from './color-math';
import { configurationLimits, harmonyNames, semanticColorNames } from './configuration';
import type { Configuration } from './configuration';
import { summarizeContrast } from './display';
import type { Theme } from './generate-theme';
import { outputFileIds } from './output-files';
import type { OutputFile, OutputFileId } from './output-files';
import type { ThemeMode } from './roles';
import { themeVerdict } from './theme-verdict';
import type { StylesheetOptions } from './stylesheet';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type DesignTokensPage = {
  /** The last configuration the page accepted. */
  configuration: () => Configuration;
  /** The theme generated from that configuration. */
  theme: () => Theme;
  /** Every file the page offers, as the page currently shows them. */
  files: () => OutputFile[];
  previewMode: () => ThemeMode;
  stylesheetOptions: () => Required<StylesheetOptions>;
  /**
   * Validates a whole configuration and applies it, or leaves the theme as it was. Returns a
   * sentence saying what was wrong, or `null` when the change was applied.
   */
  commit: (candidate: unknown) => string | null;
  /**
   * Reads pasted CSS variables or hex colors and applies them over the current theme. Returns a
   * sentence saying what was wrong, or `null` when it was applied.
   */
  applyPastedTheme: (text: string) => string | null;
  /** Puts the default configuration back, as the reset button does. */
  reset: () => void;
  /** Switches the preview between light and dark. The site's own theme does not change. */
  setPreviewMode: (mode: ThemeMode) => void;
  setStylesheetOptions: (options: Required<StylesheetOptions>) => void;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const hexInput = (description: string): z.ZodString =>
  z
    .string()
    .refine((value) => normalizeHex(value) !== null, {
      error: 'must be a hex color such as #4f46e5 (three or six digits).',
    })
    .describe(description);

const numberInput = (
  limits: { minimum: number; maximum: number },
  description: string,
): z.ZodNumber => z.number().min(limits.minimum).max(limits.maximum).describe(description);

const modeInput = z.enum(['light', 'dark']);
const fileInput = z.enum(outputFileIds);

const roundNumber = (value: number): number => Math.round(value * 10_000) / 10_000;

/** The configuration, theme summary, and contrast totals that every change answers with. */
const summary = (page: DesignTokensPage): object => {
  const theme = page.theme();
  const mode = page.previewMode();
  const contrast = Object.fromEntries(
    (['light', 'dark'] as const).map((name) => {
      const totals = summarizeContrast(theme.contrast[name]);

      return [
        name,
        {
          requiredPassing: totals.requiredPassing,
          requiredTotal: totals.requiredTotal,
          advisoryFailing: totals.advisoryFailing,
        },
      ];
    }),
  );

  return {
    verdict: describeVerdict(themeVerdict(theme)),
    configuration: page.configuration(),
    previewMode: mode,
    stylesheetOptions: page.stylesheetOptions(),
    brand: { hex: theme.brand.hex, step: theme.brand.step },
    scales: theme.scaleList.map((scale) => scale.name),
    roles: Object.fromEntries(
      (['light', 'dark'] as const).map((name) => [
        name,
        {
          primary: colorToHex(theme.roles[name].primary.color),
          background: colorToHex(theme.roles[name].background.color),
          foreground: colorToHex(theme.roles[name].foreground.color),
        },
      ]),
    ),
    contrast,
    notes: theme.notes,
    files: page.files().map((file) => ({ id: file.id, fileName: file.fileName })),
  };
};

/** Applies a change to the configuration, then answers with the summary or the reason it failed. */
const change = async (
  page: DesignTokensPage,
  edit: (configuration: Configuration) => unknown,
): Promise<object> => {
  const error = page.commit(edit(page.configuration()));
  if (error) return { ok: false, error };

  await page.settled();

  return { ok: true, ...summary(page) };
};

const contrastReport = (page: DesignTokensPage, mode: ThemeMode): object => {
  const entries = page.theme().contrast[mode];
  const totals = summarizeContrast(entries);

  return {
    mode,
    requiredPassing: totals.requiredPassing,
    requiredTotal: totals.requiredTotal,
    advisoryFailing: totals.advisoryFailing,
    pairs: entries.map((entry) => ({
      foreground: entry.foreground,
      background: entry.background,
      kind: entry.kind,
      threshold: entry.threshold,
      ratio: entry.ratio,
      passes: entry.passes,
      required: entry.required,
      description: entry.description,
    })),
  };
};

const extraColorInput = z.object({
  which: z.enum(['secondary', 'tertiary']).describe('Which extra brand color to change.'),
  mode: z
    .enum(['off', 'derived', 'hand-picked'])
    .describe(
      'off removes it. derived computes it from the brand with the harmony. hand-picked uses the color given.',
    ),
  color: hexInput(
    'The hex color to use. Required when mode is hand-picked, and ignored otherwise.',
  ).optional(),
  harmony: z
    .enum(harmonyNames)
    .optional()
    .describe('Changes the harmony both extra colors derive from, in the same step.'),
});

const semanticField = (name: string): z.ZodOptional<z.ZodNullable<z.ZodString>> =>
  hexInput(`A hex color to use for ${name}, or null to go back to the derived color.`)
    .nullable()
    .optional();

const semanticInput = z.object({
  success: semanticField('success'),
  warning: semanticField('warning'),
  info: semanticField('info'),
  destructive: semanticField('destructive'),
});

const fontInput = (role: string): z.ZodOptional<z.ZodString> =>
  z
    .string()
    .optional()
    .describe(
      `A CSS font-family list for the ${role} font, such as 'Geist Variable', sans-serif. Fonts the site does not load fall back to the next family in the preview.`,
    );

export const createWebMcpTools = (page: DesignTokensPage): ExperimentTool[] => [
  defineTool({
    name: 'get_theme',
    title: 'Read the theme',
    description:
      'Returns the page’s plain verdict and next steps, the configuration the page is using, the brand color and its scale step, the scale names, the main light and dark roles, contrast totals for both modes, the generator’s notes, and the list of output files.',
    input: z.object({}),
    readOnly: true,
    // Font lists are text a visitor typed.
    untrustedContent: true,
    run: () => ({ ok: true, ...summary(page) }),
  }),
  defineTool({
    name: 'get_output_file',
    title: 'Read an output file',
    description:
      'Returns the full text of one file the page offers: the app.css stylesheet, primitives, light, dark, the resolver, or the combined tokens file for an agent’s context. It reflects the current configuration and stylesheet options.',
    input: z.object({
      file: fileInput.describe(
        'Which file: stylesheet, primitives, light, dark, resolver, or combined.',
      ),
    }),
    readOnly: true,
    untrustedContent: true,
    run: ({ file }: { file: OutputFileId }) => {
      const found = page.files().find((entry) => entry.id === file);
      if (!found) return { ok: false, error: `There is no file named ${file}.` };

      return {
        ok: true,
        id: found.id,
        fileName: found.fileName,
        mimeType: found.mimeType,
        destination: found.destination,
        content: found.content,
      };
    },
  }),
  defineTool({
    name: 'get_contrast_report',
    title: 'Read the contrast report',
    description:
      'Returns every foreground and background pair the generator checks in light or dark mode, with its measured ratio, threshold, and whether it passes. Required pairs are enforced, and advisory pairs are only reported.',
    input: z.object({
      mode: modeInput.optional().describe('light or dark. Defaults to the preview’s current mode.'),
    }),
    readOnly: true,
    run: ({ mode }: { mode?: ThemeMode }) => ({
      ok: true,
      ...contrastReport(page, mode ?? page.previewMode()),
    }),
  }),
  defineTool({
    name: 'set_brand_color',
    title: 'Set the brand color',
    description:
      'Sets the brand color on the page as a hex value. The brand scale, the primary role, the preview, the stylesheet, and the token files all change. A color that is not hex is refused and the theme stays as it was.',
    input: z.object({
      color: hexInput('The brand color as hex, such as #0d9488 or #0d9.'),
    }),
    run: ({ color }: { color: string }) =>
      change(page, (current) => ({ ...current, brand: color })),
  }),
  defineTool({
    name: 'set_extra_brand_color',
    title: 'Set or clear the second or third color',
    description:
      'Turns the second or third brand color off, derives it from the brand by harmony, or sets it by hand. It adds or removes a brand-secondary or brand-tertiary scale on the page and feeds the chart colors. Optionally changes the harmony in the same step.',
    input: extraColorInput,
    run: ({
      which,
      mode,
      color,
      harmony,
    }: {
      which: 'secondary' | 'tertiary';
      mode: 'off' | 'derived' | 'hand-picked';
      color?: string;
      harmony?: (typeof harmonyNames)[number];
    }) => {
      if (mode === 'hand-picked' && color === undefined) {
        return { ok: false, error: 'color: a hand-picked color needs a hex color.' };
      }

      return change(page, (current) => ({
        ...current,
        ...(harmony ? { harmony } : {}),
        [which]: mode === 'hand-picked' ? { mode, color } : { mode },
      }));
    },
  }),
  defineTool({
    name: 'set_harmony',
    title: 'Set the harmony',
    description:
      'Sets the harmony that derives the second and third brand colors from the brand: analogous, complementary, split-complementary, or triadic. It changes those scales on the page only when they are turned on and not hand-picked.',
    input: z.object({
      harmony: z.enum(harmonyNames).describe('The harmony to derive extra colors with.'),
    }),
    run: ({ harmony }: { harmony: (typeof harmonyNames)[number] }) =>
      change(page, (current) => ({ ...current, harmony })),
  }),
  defineTool({
    name: 'set_semantic_colors',
    title: 'Override semantic colors',
    description:
      'Sets or clears hand-picked colors for success, warning, info, and destructive. A hex color replaces the derived one on the page, and null puts the derived color back. A color left out keeps its current setting.',
    input: semanticInput,
    run: (overrides: Partial<Record<(typeof semanticColorNames)[number], string | null>>) =>
      change(page, (current) => {
        const next: Record<string, string> = { ...current.semanticOverrides };

        for (const name of semanticColorNames) {
          const value = overrides[name];
          if (value === null) delete next[name];
          else if (value !== undefined) next[name] = value;
        }

        return { ...current, semanticOverrides: next };
      }),
  }),
  defineTool({
    name: 'set_shape_and_spacing',
    title: 'Set tint, radius, and spacing',
    description:
      'Sets how strongly the neutral scale is tinted toward the brand, the corner radius in rem, and the spacing base in rem on the page. A value left out keeps its current setting, and one out of range is refused.',
    input: z.object({
      neutralTint: numberInput(
        configurationLimits.neutralTint,
        'Neutral tint from 0 to 1.',
      ).optional(),
      radius: numberInput(
        configurationLimits.radius,
        'Corner radius in rem, from 0 to 2.',
      ).optional(),
      spacing: numberInput(
        configurationLimits.spacing,
        'Spacing base in rem, from 0.1 to 0.5.',
      ).optional(),
    }),
    run: (values: { neutralTint?: number; radius?: number; spacing?: number }) =>
      change(page, (current) => ({
        ...current,
        neutralTint: values.neutralTint ?? current.neutralTint,
        radius: values.radius ?? current.radius,
        spacing: values.spacing ?? current.spacing,
      })),
  }),
  defineTool({
    name: 'set_fonts',
    title: 'Set the font families',
    description:
      'Sets the sans, heading, and mono font-family lists on the page. They change the preview, the font variables in app.css, and the font tokens. A list left out keeps its current value, and an unsafe list is refused.',
    input: z.object({
      sans: fontInput('sans'),
      heading: fontInput('heading'),
      mono: fontInput('mono'),
    }),
    run: (values: { sans?: string; heading?: string; mono?: string }) =>
      change(page, (current) => ({
        ...current,
        fonts: {
          sans: values.sans ?? current.fonts.sans,
          heading: values.heading ?? current.fonts.heading,
          mono: values.mono ?? current.fonts.mono,
        },
      })),
  }),
  defineTool({
    name: 'set_type_scale',
    title: 'Set the type scale',
    description:
      'Sets the base font size in rem and the ratio between type steps on the page. They change the preview text, the text size variables in app.css, and the type tokens. A value left out keeps its current setting.',
    input: z.object({
      baseSize: numberInput(
        {
          minimum: configurationLimits.typeBaseSize.minimum,
          maximum: configurationLimits.typeBaseSize.maximum,
        },
        'Base size in rem, from 0.75 to 1.5.',
      ).optional(),
      ratio: numberInput(
        configurationLimits.typeRatio,
        'Ratio between steps, from 1.067 to 1.5.',
      ).optional(),
    }),
    run: (values: { baseSize?: number; ratio?: number }) =>
      change(page, (current) => ({
        ...current,
        typeScale: {
          baseSize: values.baseSize ?? current.typeScale.baseSize,
          ratio: values.ratio === undefined ? current.typeScale.ratio : roundNumber(values.ratio),
        },
      })),
  }),
  defineTool({
    name: 'set_preview_mode',
    title: 'Set the preview mode',
    description:
      'Switches the live preview and the contrast report on the page between light and dark. Only the preview changes, and the site’s own theme and the generated files stay as they are.',
    input: z.object({ mode: modeInput.describe('light or dark.') }),
    run: async ({ mode }: { mode: ThemeMode }) => {
      page.setPreviewMode(mode);
      await page.settled();

      return { ok: true, ...summary(page) };
    },
  }),
  defineTool({
    name: 'set_stylesheet_options',
    title: 'Set the stylesheet options',
    description:
      'Chooses whether app.css replaces Tailwind’s neutral scale with the tinted one, and whether it includes the semantic scales and the common named colors. It changes the stylesheet text on the page. An option left out keeps its setting.',
    input: z.object({
      overrideNeutral: z
        .boolean()
        .optional()
        .describe('Replace Tailwind’s neutral scale with the tinted one.'),
      includeNamedPalette: z
        .boolean()
        .optional()
        .describe('Include the semantic scales and the common named colors.'),
    }),
    run: async (values: { overrideNeutral?: boolean; includeNamedPalette?: boolean }) => {
      const current = page.stylesheetOptions();

      page.setStylesheetOptions({
        overrideNeutral: values.overrideNeutral ?? current.overrideNeutral,
        includeNamedPalette: values.includeNamedPalette ?? current.includeNamedPalette,
      });
      await page.settled();

      return { ok: true, ...summary(page) };
    },
  }),
  defineTool({
    name: 'apply_pasted_theme',
    title: 'Apply pasted colors',
    description:
      'Reads a pasted block of CSS variables (a shadcn :root with --primary, and optionally --destructive and --radius, in hex, oklch, rgb, or hsl) or a list of hex colors, and applies it to the page. In a list, the first color is the brand color and the next two become the second and third brand colors. Nothing it cannot read changes the theme.',
    input: z.object({
      text: z.string().min(1).max(20_000).describe('The pasted CSS variables or hex colors.'),
    }),
    run: async ({ text }: { text: string }) => {
      const error = page.applyPastedTheme(text);
      if (error) return { ok: false, error };
      await page.settled();

      return { ok: true, ...summary(page) };
    },
  }),
  defineTool({
    name: 'reset_theme',
    title: 'Reset to the defaults',
    description:
      'Puts every setting on the page back to its default: the indigo brand color, no extra colors, no overrides, and the default radius, fonts, type scale, and spacing. The preview mode and the stylesheet options stay as they are.',
    input: z.object({}),
    run: async () => {
      page.reset();
      await page.settled();

      return { ok: true, ...summary(page) };
    },
  }),
];
