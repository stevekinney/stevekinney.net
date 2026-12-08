import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import ContrastReport from './contrast-report.svelte';
import ControlsPanel from './controls-panel.svelte';
import { generateTheme } from './generate-theme';
import OutputPanel from './output-panel.svelte';
import { buildOutputFiles } from './output-files';
import Preview from './preview.svelte';
import ScalesSection from './scales-section.svelte';

const theme = generateTheme({
  ...defaultConfiguration,
  secondary: { mode: 'derived' },
  tertiary: { mode: 'hand-picked', color: '#f59e0b' },
});
const noop = (): null => null;

describe('server rendering', () => {
  it('renders the preview with the generated variables on its own container only', () => {
    const { body } = render(Preview, { props: { theme, mode: 'dark', onmodechange: noop } });

    expect(body).toContain('data-testid="theme-preview"');
    expect(body).toContain('--primary: oklch(');
    expect(body).toContain('color-scheme: dark');
    expect(body).toContain('<code>shadcn/ui</code>');
  });

  it('renders the brand, neutral and semantic scales, and folds the common colors', () => {
    const { body } = render(ScalesSection, { props: { theme } });

    for (const name of ['brand', 'brand-secondary', 'brand-tertiary', 'neutral', 'success']) {
      expect(body).toContain(`aria-label="${name} scale"`);
    }
    expect(body).toContain('Your color');
    expect(body).toContain('Common colors');
    expect(body).not.toContain('aria-label="rose scale"');
  });

  it('renders the controls with a label on every field', () => {
    const { body } = render(ControlsPanel, {
      props: {
        configuration: theme.configuration,
        theme,
        actions: {
          setBrand: noop,
          setHarmony: noop,
          setExtraColor: noop,
          setSemanticOverride: noop,
          setNeutralTint: noop,
          setRadius: noop,
          setFont: noop,
          setTypeBaseSize: noop,
          setTypeRatio: noop,
          setSpacing: noop,
          reset: () => {},
        },
        preview: createRawSnippet(() => ({ render: () => '<div data-stub-preview></div>' })),
      },
    });

    for (const label of ['Brand color', 'Harmony', 'Corner radius', 'Sans font', 'Spacing base']) {
      expect(body).toContain(label);
    }
  });

  it('puts the preview after the brand color and ahead of the other controls', () => {
    const { body } = render(ControlsPanel, {
      props: {
        configuration: theme.configuration,
        theme,
        actions: {
          setBrand: noop,
          setHarmony: noop,
          setExtraColor: noop,
          setSemanticOverride: noop,
          setNeutralTint: noop,
          setRadius: noop,
          setFont: noop,
          setTypeBaseSize: noop,
          setTypeRatio: noop,
          setSpacing: noop,
          reset: () => {},
        },
        preview: createRawSnippet(() => ({ render: () => '<div data-stub-preview></div>' })),
      },
    });
    const preview = body.indexOf('data-stub-preview');

    expect(body.indexOf('Brand color')).toBeLessThan(preview);
    expect(preview).toBeLessThan(body.indexOf('Corner radius'));
  });

  it('renders the contrast report in words', () => {
    const { body } = render(ContrastReport, {
      props: { theme, mode: 'light', onmodechange: noop },
    });

    // It opens on the pairs under their ratio. The passing ones are behind a button.
    expect(body).toContain('Falls short');
    expect(body).toContain('Advisory');
    expect(body).not.toContain('Passes');
    expect(body).toMatch(/Show all \d+ pairs/);
  });

  it('renders only the selected file', () => {
    const files = buildOutputFiles(theme, {});
    const { body } = render(OutputPanel, {
      props: {
        files,
        selectedId: 'resolver',
        stylesheetOptions: { overrideNeutral: true, includeNamedPalette: false },
        copyStatus: null,
        onselect: () => {},
        onoptions: () => {},
        oncopy: async () => true,
        oncopysetup: async () => {},
        ondownload: () => {},
      },
    });

    expect(body).toContain('Download <code>theme.resolver.json</code>');
    expect(body).not.toContain('--color-brand-500');
  });
});
