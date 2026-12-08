import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { generateTheme } from './generate-theme';
import { shadcnRoleNames } from './roles';
import { cssVariableMap, generateStylesheet } from './stylesheet';

const theme = generateTheme({
  ...defaultConfiguration,
  secondary: { mode: 'derived' },
  tertiary: { mode: 'derived' },
});

const block = (css: string, header: string): string => {
  const start = css.indexOf(`${header} {`);
  if (start === -1) throw new Error(`No ${header} block`);
  return css.slice(start, css.indexOf('\n}', start));
};

describe('generateStylesheet', () => {
  const css = generateStylesheet(theme);

  it('is balanced, free of NaN, and has the four blocks in the app’s order', () => {
    expect(css.split('{').length).toBe(css.split('}').length);
    expect(css).not.toMatch(/NaN|undefined|Infinity/);
    const order = ['@custom-variant dark', '@theme inline {', '@theme {', ':root {', '.dark {'].map(
      (marker) => css.indexOf(marker),
    );
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('defines every shadcn variable in :root and .dark', () => {
    for (const name of shadcnRoleNames) {
      expect(block(css, ':root'), name).toContain(`  --${name}: oklch(`);
      expect(block(css, '.dark'), name).toContain(`  --${name}: oklch(`);
      expect(block(css, '@theme inline'), name).toContain(`--color-${name}: var(--${name});`);
    }
  });

  it('defines --radius in :root only', () => {
    expect(block(css, ':root')).toContain('--radius: 0.625rem;');
    expect(block(css, '.dark')).not.toContain('--radius:');
  });

  it('adds success, warning and info in shadcn’s documented pattern', () => {
    for (const name of ['success', 'warning', 'info']) {
      expect(block(css, ':root')).toContain(`--${name}: oklch(`);
      expect(block(css, ':root')).toContain(`--${name}-foreground: oklch(`);
      expect(block(css, '.dark')).toContain(`--${name}-foreground: oklch(`);
      expect(block(css, '@theme inline')).toContain(`--color-${name}: var(--${name});`);
      expect(block(css, '@theme inline')).toContain(
        `--color-${name}-foreground: var(--${name}-foreground);`,
      );
    }
  });

  it('leaves out destructive-foreground, which shadcn does not have', () => {
    expect(css).not.toContain('destructive-foreground');
  });

  it('maps radius, fonts, and the heading font to the sans font', () => {
    const inline = block(css, '@theme inline');
    expect(inline).toContain('--font-heading: var(--font-sans);');
    expect(inline).toContain('--font-sans: system-ui, sans-serif;');
    expect(css).not.toContain('fonts.googleapis.com');
    expect(inline).toContain('--radius-sm: calc(var(--radius) * 0.6);');
    expect(inline).toContain('--radius-lg: var(--radius);');
    expect(inline).toContain('--radius-4xl: calc(var(--radius) * 2.6);');
  });

  it('writes a different heading font out in full', () => {
    const custom = generateTheme({
      ...defaultConfiguration,
      fonts: { ...defaultConfiguration.fonts, heading: "'Fraunces', serif" },
    });
    expect(block(generateStylesheet(custom), '@theme inline')).toContain(
      "--font-heading: 'Fraunces', serif;",
    );
  });

  it('emits the brand scales with their new names, and the extra brand scales when on', () => {
    const themeBlock = block(css, '@theme');
    for (const step of ['50', '500', '950']) {
      expect(themeBlock).toContain(`--color-brand-${step}: oklch(`);
      expect(themeBlock).toContain(`--color-brand-secondary-${step}: oklch(`);
      expect(themeBlock).toContain(`--color-brand-tertiary-${step}: oklch(`);
    }
    const plain = generateStylesheet(generateTheme(defaultConfiguration));
    expect(plain).not.toContain('brand-secondary');
    expect(plain).not.toContain('brand-tertiary');
  });

  it('puts the exact brand color in the brand scale at its step', () => {
    expect(block(css, '@theme')).toMatch(
      new RegExp(`--color-brand-${theme.brand.step}: oklch\\(${'[\\d. ]+'}\\);`),
    );
  });

  it('overrides neutral by default and leaves the named palette out', () => {
    const themeBlock = block(css, '@theme');
    expect(themeBlock).toContain('--color-neutral-500: oklch(');
    expect(themeBlock).not.toContain('--color-red-500');
    expect(themeBlock).not.toContain('--color-success-500');
  });

  it('honors the options for neutral and the named palette', () => {
    const without = block(generateStylesheet(theme, { overrideNeutral: false }), '@theme');
    expect(without).not.toContain('--color-neutral-');
    const full = block(generateStylesheet(theme, { includeNamedPalette: true }), '@theme');
    for (const name of ['red', 'rose', 'success', 'destructive']) {
      expect(full).toContain(`--color-${name}-500: oklch(`);
    }
  });

  it('emits spacing and the type scale', () => {
    const themeBlock = block(css, '@theme');
    expect(themeBlock).toContain('--spacing: 0.25rem;');
    expect(themeBlock).toContain('--text-base: 1rem;');
    expect(themeBlock).toContain('--text-base--line-height: 1.5;');
    expect(themeBlock).toContain('--text-9xl:');
  });

  it('keeps decorative dark borders translucent and exports the stronger input edge', () => {
    expect(block(css, '.dark')).toContain('--border: oklch(1 0 0 / 10%);');
    expect(block(css, '.dark')).toContain(`--input: ${cssVariableMap(theme, 'dark')['--input']};`);
    expect(theme.roles.dark.input.color.alpha).toBe(1);
  });
});

describe('cssVariableMap', () => {
  it('has every role for the mode, plus the preview-only one', () => {
    const light = cssVariableMap(theme, 'light');
    const dark = cssVariableMap(theme, 'dark');
    for (const name of shadcnRoleNames) {
      expect(light[`--${name}`], name).toMatch(/^oklch\(/);
      expect(dark[`--${name}`], name).toMatch(/^oklch\(/);
    }
    expect(light['--destructive-foreground']).toMatch(/^oklch\(/);
    expect(light['--background']).not.toBe(dark['--background']);
  });

  it('carries radius, fonts, spacing, type, and scales', () => {
    const variables = cssVariableMap(theme, 'light');
    expect(variables['--radius']).toBe('0.625rem');
    expect(variables['--font-sans']).toBe('system-ui, sans-serif');
    expect(variables['--spacing']).toBe('0.25rem');
    expect(variables['--text-lg']).toBe('1.2rem');
    expect(variables['--color-brand-500']).toMatch(/^oklch\(/);
    expect(variables['--color-brand-secondary-500']).toMatch(/^oklch\(/);
    expect(Object.values(variables).every((value) => !/NaN|undefined/.test(value))).toBe(true);
  });
});
