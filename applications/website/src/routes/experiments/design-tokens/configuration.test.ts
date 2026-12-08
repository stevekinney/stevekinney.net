import { describe, expect, it } from 'vitest';

import { defaultConfiguration, parseConfiguration } from './configuration';

const parseWith = (changes: Record<string, unknown>) =>
  parseConfiguration({ ...defaultConfiguration, ...changes });

describe('parseConfiguration', () => {
  it('accepts the default configuration unchanged', () => {
    const result = parseConfiguration(defaultConfiguration);
    expect(result).toEqual({ success: true, configuration: defaultConfiguration });
  });

  it('normalizes hex colors to lowercase six digits', () => {
    const result = parseWith({
      brand: ' #ABC ',
      secondary: { mode: 'hand-picked', color: '#FDE047' },
      semanticOverrides: { warning: '#F90' },
    });
    expect(result).toMatchObject({
      success: true,
      configuration: {
        brand: '#aabbcc',
        secondary: { mode: 'hand-picked', color: '#fde047' },
        semanticOverrides: { warning: '#ff9900' },
      },
    });
  });

  it('rejects a bad brand color with a sentence that names the field', () => {
    const result = parseWith({ brand: '#12' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.message).toContain('brand: Color must be a hex color');
    }
  });

  it('rejects out-of-range, NaN and infinite numbers', () => {
    for (const radius of [-1, 99, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
      const result = parseWith({ radius });
      expect(result.success, String(radius)).toBe(false);
      if (!result.success) expect(result.message).toContain('Radius must be a number from 0 to 2');
    }
    expect(parseWith({ neutralTint: 1.5 }).success).toBe(false);
    expect(parseWith({ spacing: 0 }).success).toBe(false);
    expect(parseWith({ typeScale: { baseSize: 1, ratio: Number.NaN } }).success).toBe(false);
  });

  it('requires a color for a hand-picked extra brand color', () => {
    expect(parseWith({ secondary: { mode: 'hand-picked' } }).success).toBe(false);
    expect(parseWith({ secondary: { mode: 'sideways' } }).success).toBe(false);
  });

  it('rejects an unknown harmony and unknown keys', () => {
    expect(parseWith({ harmony: 'tetradic' }).success).toBe(false);
    expect(parseWith({ surprise: true }).success).toBe(false);
  });

  it('refuses a font list with a quote that is never closed', () => {
    for (const sans of ["'Inter", 'Inter"', `'Inter", sans-serif`, `"A'B`]) {
      const result = parseWith({ fonts: { ...defaultConfiguration.fonts, sans } });

      expect(result.success).toBe(false);
      expect(!result.success && result.message).toContain('never closed');
    }
    for (const sans of [`'Inter Variable', "Segoe UI"`, `"Joe's Font", serif`]) {
      expect(parseWith({ fonts: { ...defaultConfiguration.fonts, sans } }).success).toBe(true);
    }
  });

  it('refuses font lists with comment markers or unbalanced parentheses', () => {
    for (const sans of ['Foo /* x', 'Foo */ bar', 'Foo) , bar', 'Foo ( bar', ')(']) {
      const result = parseWith({ fonts: { ...defaultConfiguration.fonts, sans } });

      expect(result.success, sans).toBe(false);
    }
    const fine = parseWith({
      fonts: { ...defaultConfiguration.fonts, sans: 'Inter, (ok), serif' },
    });
    expect(fine.success).toBe(true);
  });

  it('refuses font lists that could break out of a CSS declaration', () => {
    const result = parseWith({
      fonts: { ...defaultConfiguration.fonts, sans: 'Inter; } body { display: none' },
    });
    expect(result.success).toBe(false);
    expect(parseWith({ fonts: { ...defaultConfiguration.fonts, mono: '' } }).success).toBe(false);
  });

  it('reports every problem in one message', () => {
    const result = parseWith({ brand: 'nope', radius: 50 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.message).toContain('brand:');
      expect(result.message).toContain('radius:');
    }
  });
});
