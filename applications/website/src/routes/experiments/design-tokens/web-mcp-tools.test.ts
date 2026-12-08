import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { defaultConfiguration } from './configuration';
import type { Configuration } from './configuration';
import { generateTheme, safeGenerateTheme } from './generate-theme';
import type { Theme } from './generate-theme';
import { applyThemeInput, parseThemeInput } from './theme-input';
import { buildOutputFiles } from './output-files';
import type { ThemeMode } from './roles';
import type { StylesheetOptions } from './stylesheet';
import { createWebMcpTools } from './web-mcp-tools';

type State = {
  configuration: Configuration;
  theme: Theme;
  previewMode: ThemeMode;
  stylesheetOptions: Required<StylesheetOptions>;
};

const setUp = (): {
  call: (name: string, input?: object) => Promise<Record<string, unknown>>;
  state: State;
  tools: ReturnType<typeof toModelContextTools>;
} => {
  const initial = generateTheme(defaultConfiguration);
  const state: State = {
    configuration: initial.configuration,
    theme: initial,
    previewMode: 'light',
    stylesheetOptions: { overrideNeutral: true, includeNamedPalette: false },
  };
  const commit = (candidate: unknown): string | null => {
    const result = safeGenerateTheme(candidate);
    if (!result.success) return result.message;

    state.configuration = result.theme.configuration;
    state.theme = result.theme;

    return null;
  };
  const tools = toModelContextTools(
    'design-tokens',
    createWebMcpTools({
      configuration: () => state.configuration,
      theme: () => state.theme,
      files: () => buildOutputFiles(state.theme, state.stylesheetOptions),
      previewMode: () => state.previewMode,
      stylesheetOptions: () => state.stylesheetOptions,
      commit,
      applyPastedTheme: (text) => {
        const parsed = parseThemeInput(text);
        if (!parsed.ok) return parsed.message;

        return commit(applyThemeInput(state.configuration, parsed.patch));
      },
      reset: () => {
        commit(defaultConfiguration);
      },
      setPreviewMode: (mode) => {
        state.previewMode = mode;
      },
      setStylesheetOptions: (options) => {
        state.stylesheetOptions = options;
      },
      settled: () => Promise.resolve(),
    }),
  );
  const options = { signal: new AbortController().signal };

  return {
    state,
    tools,
    call: async (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `design_tokens_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return (await tool.execute(input, options)) as Record<string, unknown>;
    },
  };
};

describe('design tokens WebMCP tools', () => {
  it('describes every tool and marks the reading tools read-only', () => {
    const { tools } = setUp();

    expect(tools.length).toBeGreaterThanOrEqual(10);
    for (const tool of tools) {
      expect(tool.title?.length).toBeGreaterThan(0);
      expect(tool.description.length).toBeGreaterThan(40);
    }

    const readOnly = tools
      .filter((tool) => tool.annotations?.readOnlyHint)
      .map((tool) => tool.name);

    expect(readOnly).toEqual([
      'design_tokens_get_theme',
      'design_tokens_get_output_file',
      'design_tokens_get_contrast_report',
    ]);
  });

  it('reads the theme without changing it', async () => {
    const { call, state } = setUp();

    const result = await call('get_theme');

    expect(result).toMatchObject({ ok: true, previewMode: 'light' });
    expect(result.brand).toMatchObject({ hex: '#4338ca' });
    expect(state.configuration).toEqual(defaultConfiguration);
  });

  it('answers with the same verdict words the page shows', async () => {
    const { call } = setUp();

    const result = await call('get_theme');

    expect(result.verdict).toEqual({
      headline: 'Every required contrast check passes in light and dark mode.',
      tone: 'good',
      toneLabel: 'Looks good',
      detail:
        'Decorative borders are advisory. The report measures both unrounded sRGB and exported hex.',
      steps: ['Download `app.css` or the token files under Files.'],
    });
  });

  it('applies pasted colors, and refuses text it cannot read', async () => {
    const { call, state } = setUp();

    const applied = await call('apply_pasted_theme', { text: '#0d9488 #f59e0b' });

    expect(applied).toMatchObject({ ok: true });
    expect(state.configuration.brand).toBe('#0d9488');
    expect(state.configuration.secondary).toEqual({ mode: 'hand-picked', color: '#f59e0b' });

    const refused = await call('apply_pasted_theme', { text: 'no colors here' });

    expect(refused).toMatchObject({ ok: false });
    expect(state.configuration.brand).toBe('#0d9488');
  });

  it('reads each output file by name', async () => {
    const { call, state } = setUp();

    const primitives = await call('get_output_file', { file: 'primitives' });

    expect(primitives).toMatchObject({ ok: true, fileName: 'primitives.tokens.json' });
    const parsed = JSON.parse(primitives.content as string) as { color: object };
    expect(parsed.color).toBeDefined();
    expect(JSON.stringify(parsed)).toContain(state.theme.brand.hex);

    const stylesheet = await call('get_output_file', { file: 'stylesheet' });

    expect(stylesheet.content).toContain('--color-brand-500');
    await expect(call('get_output_file', { file: 'nothing' })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('reads the contrast report for a mode', async () => {
    const { call } = setUp();

    const dark = await call('get_contrast_report', { mode: 'dark' });
    const fallback = await call('get_contrast_report');

    expect(dark).toMatchObject({ ok: true, mode: 'dark' });
    expect(fallback.mode).toBe('light');
    expect((dark.pairs as unknown[]).length).toBeGreaterThan(5);
  });

  it('sets the brand color and answers with the new theme', async () => {
    const { call, state } = setUp();

    const result = await call('set_brand_color', { color: '#0D9488' });

    expect(result).toMatchObject({ ok: true, brand: { hex: '#0d9488' } });
    expect(state.configuration.brand).toBe('#0d9488');
  });

  it('refuses a color that is not hex and keeps the last theme', async () => {
    const { call, state } = setUp();

    const result = await call('set_brand_color', { color: 'teal' });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('color');
    expect(state.configuration).toEqual(defaultConfiguration);
  });

  it('turns the second color on, hand-picks it, and turns it off', async () => {
    const { call, state } = setUp();

    const derived = await call('set_extra_brand_color', {
      which: 'secondary',
      mode: 'derived',
      harmony: 'triadic',
    });

    expect(derived.scales).toContain('brand-secondary');
    expect(state.configuration).toMatchObject({
      harmony: 'triadic',
      secondary: { mode: 'derived' },
    });

    await call('set_extra_brand_color', {
      which: 'tertiary',
      mode: 'hand-picked',
      color: '#ff6600',
    });
    expect(state.configuration.tertiary).toEqual({ mode: 'hand-picked', color: '#ff6600' });

    const off = await call('set_extra_brand_color', { which: 'secondary', mode: 'off' });

    expect(off.scales).not.toContain('brand-secondary');
  });

  it('asks for a color when one is hand-picked without it', async () => {
    const { call, state } = setUp();

    const result = await call('set_extra_brand_color', { which: 'secondary', mode: 'hand-picked' });

    expect(result.ok).toBe(false);
    expect(state.configuration.secondary).toEqual({ mode: 'off' });
  });

  it('sets the harmony', async () => {
    const { call, state } = setUp();

    await call('set_harmony', { harmony: 'complementary' });

    expect(state.configuration.harmony).toBe('complementary');
    await expect(call('set_harmony', { harmony: 'square' })).resolves.toMatchObject({ ok: false });
  });

  it('sets and clears semantic overrides, keeping the ones it is not told about', async () => {
    const { call, state } = setUp();

    await call('set_semantic_colors', { warning: '#f59e0b', info: '#0ea5e9' });
    expect(state.configuration.semanticOverrides).toEqual({
      warning: '#f59e0b',
      info: '#0ea5e9',
    });

    await call('set_semantic_colors', { warning: null });
    expect(state.configuration.semanticOverrides).toEqual({ info: '#0ea5e9' });
  });

  it('sets the tint, radius, and spacing, and keeps what it is not given', async () => {
    const { call, state } = setUp();

    await call('set_shape_and_spacing', { radius: 0.25, spacing: 0.3 });

    expect(state.configuration).toMatchObject({
      radius: 0.25,
      spacing: 0.3,
      neutralTint: defaultConfiguration.neutralTint,
    });
    await expect(call('set_shape_and_spacing', { radius: 9 })).resolves.toMatchObject({
      ok: false,
    });
    expect(state.configuration.radius).toBe(0.25);
  });

  it('sets fonts, and applies none of them when one is unsafe', async () => {
    const { call, state } = setUp();

    await call('set_fonts', { sans: "'Inter', sans-serif", mono: 'monospace' });
    expect(state.configuration.fonts).toMatchObject({
      sans: "'Inter', sans-serif",
      mono: 'monospace',
    });

    const refused = await call('set_fonts', {
      heading: 'Georgia, serif',
      sans: 'Inter; color: red',
    });

    expect(refused.ok).toBe(false);
    expect(state.configuration.fonts.heading).toBe(defaultConfiguration.fonts.heading);
    expect(state.configuration.fonts.sans).toBe("'Inter', sans-serif");
  });

  it('sets the type scale', async () => {
    const { call, state } = setUp();

    await call('set_type_scale', { baseSize: 1.125, ratio: 1.25 });

    expect(state.configuration.typeScale).toEqual({ baseSize: 1.125, ratio: 1.25 });
    await expect(call('set_type_scale', { ratio: 3 })).resolves.toMatchObject({ ok: false });
  });

  it('sets the preview mode and the stylesheet options', async () => {
    const { call, state } = setUp();

    await call('set_preview_mode', { mode: 'dark' });
    expect(state.previewMode).toBe('dark');

    await call('set_stylesheet_options', { includeNamedPalette: true });
    expect(state.stylesheetOptions).toEqual({ overrideNeutral: true, includeNamedPalette: true });
    await expect(call('set_preview_mode', { mode: 'sepia' })).resolves.toMatchObject({ ok: false });
  });

  it('returns only JSON-serializable results', async () => {
    const { call } = setUp();
    const results = [
      await call('get_theme'),
      await call('get_contrast_report', { mode: 'light' }),
      await call('get_contrast_report', { mode: 'dark' }),
      await call('set_brand_color', { color: '#0d9488' }),
      await call('set_stylesheet_options', { includeNamedPalette: true }),
      await call('reset_theme'),
    ];

    for (const result of results) {
      expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    }
  });

  it('resets every setting to the defaults', async () => {
    const { call, state } = setUp();

    await call('set_brand_color', { color: '#0d9488' });
    await call('set_extra_brand_color', { which: 'secondary', mode: 'derived' });
    await call('set_stylesheet_options', { includeNamedPalette: true });
    await call('reset_theme');

    expect(state.configuration).toEqual(defaultConfiguration);
    // The description says the stylesheet options stay as they are.
    expect(state.stylesheetOptions.includeNamedPalette).toBe(true);
  });
});
