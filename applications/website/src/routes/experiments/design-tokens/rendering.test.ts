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
  });

  it('renders every scale, including the extra brand colors', () => {
    const { body } = render(ScalesSection, { props: { theme } });

    for (const name of ['brand', 'brand-secondary', 'brand-tertiary', 'neutral', 'rose']) {
      expect(body).toContain(`aria-label="${name} scale"`);
    }
    expect(body).toContain('Your color');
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
      },
    });

    for (const label of ['Brand color', 'Harmony', 'Corner radius', 'Sans font', 'Spacing base']) {
      expect(body).toContain(label);
    }
  });

  it('renders the contrast report in words', () => {
    const { body } = render(ContrastReport, { props: { theme, mode: 'light' } });

    expect(body).toContain('Passes');
    expect(body).toContain('Falls short (advisory)');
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
        ondownload: () => {},
      },
    });

    expect(body).toContain('Download theme.resolver.json');
    expect(body).not.toContain('--color-brand-500');
  });
});
