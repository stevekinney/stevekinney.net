import { describe, expect, it } from 'vitest';

import { colorToHex, contrastRatio, isOklchInGamut, minimumContrastRatio } from './color-math';
import { defaultConfiguration } from './configuration';
import type { Configuration } from './configuration';
import { generateTheme, safeGenerateTheme } from './generate-theme';
import { roleNames } from './roles';
import type { ThemeMode } from './roles';
import { scaleEntries, scaleSteps } from './scales';

const modes: ThemeMode[] = ['light', 'dark'];

const variedBrands = [
  '#4f46e5',
  '#fde047',
  '#0b1f4b',
  '#808080',
  '#ffffff',
  '#000000',
  '#e11d48',
  '#10b981',
  '#757575',
  '#777777',
  '#f97316',
  '#06b6d4',
];

const withBrand = (brand: string, extra: Partial<Configuration> = {}): Configuration => ({
  ...defaultConfiguration,
  brand,
  ...extra,
});

describe('generateTheme', () => {
  it('builds every scale, role, and report for the default configuration', () => {
    const theme = generateTheme(defaultConfiguration);
    expect(theme.scaleList.map((scale) => scale.name)).toEqual([
      'brand',
      'neutral',
      'success',
      'warning',
      'info',
      'destructive',
      'red',
      'orange',
      'amber',
      'yellow',
      'lime',
      'green',
      'emerald',
      'teal',
      'cyan',
      'sky',
      'blue',
      'indigo',
      'violet',
      'purple',
      'fuchsia',
      'pink',
      'rose',
    ]);
    for (const mode of modes) {
      expect(Object.keys(theme.roles[mode])).toEqual([...roleNames]);
    }
    expect(theme.nonColor.typeScale).toHaveLength(13);
  });

  it('puts the exact brand color at its nearest step and says so', () => {
    const theme = generateTheme(defaultConfiguration);
    expect(theme.brand.hex).toBe('#4338ca');
    expect(colorToHex(theme.scales.brand.steps[theme.brand.step])).toBe('#4338ca');
    expect(theme.notes[0]).toContain(`brand-${theme.brand.step}, exactly as typed`);
    expect(theme.roles.light.primary.color).toBe(theme.scales.brand.steps[theme.brand.step]);
  });

  it.each(variedBrands)(
    'reports only true passes and keeps the generated static pairs readable for %s',
    (brand) => {
      const theme = generateTheme(withBrand(brand));
      for (const mode of modes) {
        for (const entry of theme.contrast[mode]) {
          expect(entry.passes, `${mode} ${entry.description} ${entry.ratio}`).toBe(
            entry.ratio >= entry.threshold,
          );
          if (entry.required && !entry.description.startsWith('Nova')) {
            expect(entry.passes, `${brand} ${mode} ${entry.description} ${entry.ratio}`).toBe(true);
          }
        }
      }
    },
  );

  it('recomputes each static ratio from the role colors', () => {
    const theme = generateTheme(defaultConfiguration);
    for (const mode of modes) {
      for (const entry of theme.contrast[mode]) {
        if (entry.backgroundCss) continue;
        const measured = minimumContrastRatio(
          theme.roles[mode][entry.foreground].color,
          theme.roles[mode][entry.background].color,
        );
        expect(Math.abs(measured - entry.ratio)).toBeLessThan(0.0101);
      }
    }
  });

  it('keeps exact overrides and reports a destructive hover shortfall', () => {
    const configuration = withBrand('#fde047', {
      harmony: 'triadic',
      secondary: { mode: 'derived' },
      tertiary: { mode: 'hand-picked', color: '#0b1f4b' },
      semanticOverrides: {
        warning: '#fde047',
        destructive: '#7f1d1d',
        success: '#ffffff',
        info: '#000000',
      },
      neutralTint: 1,
    });
    const theme = generateTheme(configuration);
    expect(colorToHex(theme.roles.light.destructive.color)).toBe('#7f1d1d');
    const failures = theme.contrast.dark.filter((entry) => entry.required && !entry.passes);
    expect(failures.map(({ description }) => description)).toEqual([
      'Nova destructive button on hover',
    ]);
    expect(theme.scaleList.map((scale) => scale.name).slice(0, 3)).toEqual([
      'brand',
      'brand-secondary',
      'brand-tertiary',
    ]);
  });

  it('catches the former sample’s primary hover shortfall without changing its brand', () => {
    const theme = generateTheme(withBrand('#4f46e5'));
    const checks = theme.contrast.light;
    expect(
      checks.find((entry) => entry.description === 'primary-foreground on primary')?.passes,
    ).toBe(true);
    expect(
      checks.find((entry) => entry.description === 'Nova primary button on hover over background'),
    ).toMatchObject({ passes: false, ratio: 4.01, threshold: 4.5 });
    expect(colorToHex(theme.roles.light.primary.color)).toBe('#4f46e5');
  });

  it('chooses a foreground that passes at full precision and after export', () => {
    const theme = generateTheme(withBrand('#752735'));
    const fill = theme.roles.light.success.color;
    const formerForeground = theme.scales.neutral.steps['50'];
    expect(contrastRatio(formerForeground, fill)).toBeGreaterThan(4.5);
    expect(minimumContrastRatio(formerForeground, fill)).toBeCloseTo(4.489, 3);
    const foreground = theme.roles.light['success-foreground'].color;
    expect(minimumContrastRatio(foreground, fill)).toBeGreaterThanOrEqual(4.5);
  });

  it('uses pure white or black when the tinted neutrals cannot read on a fill, and says so', () => {
    const theme = generateTheme(withBrand('#757575'));
    const fallbackNotes = theme.notes.filter((note) => note.includes('pure'));
    expect(fallbackNotes.length).toBeGreaterThan(0);
    const foreground = theme.roles.light['primary-foreground'];
    expect(foreground.reference).toBeNull();
    expect(contrastRatio(foreground.color, theme.roles.light.primary.color)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('keeps shadcn’s secondary, accent and muted to neutral steps with no brand hue', () => {
    const theme = generateTheme(defaultConfiguration);
    for (const mode of modes) {
      for (const name of ['secondary', 'accent', 'muted'] as const) {
        expect(theme.roles[mode][name].reference?.scale).toBe('neutral');
      }
    }
  });

  it('keeps every color in gamut and every scale monotonic, for each varied brand', () => {
    for (const brand of variedBrands) {
      const theme = generateTheme(
        withBrand(brand, { secondary: { mode: 'derived' }, tertiary: { mode: 'derived' } }),
      );
      for (const scale of theme.scaleList) {
        const entries = scaleEntries(scale);
        expect(entries).toHaveLength(scaleSteps.length);
        entries.forEach(({ color, step }, index) => {
          expect(isOklchInGamut(color), `${brand} ${scale.name}-${step}`).toBe(true);
          if (index > 0) {
            expect(color.l, `${brand} ${scale.name}-${step}`).toBeLessThan(
              entries[index - 1].color.l,
            );
          }
        });
      }
    }
  });

  it('uses brand extras for the first chart colors and common hues for the rest', () => {
    const plain = generateTheme(defaultConfiguration);
    expect(plain.roles.light['chart-1'].reference?.scale).toBe('brand');
    const named = ['chart-2', 'chart-3', 'chart-4', 'chart-5'] as const;
    expect(new Set(named.map((name) => plain.roles.light[name].reference?.scale)).size).toBe(4);

    const withExtras = generateTheme(
      withBrand('#4f46e5', { secondary: { mode: 'derived' }, tertiary: { mode: 'derived' } }),
    );
    expect(withExtras.roles.light['chart-2'].reference?.scale).toBe('brand-secondary');
    expect(withExtras.roles.light['chart-3'].reference?.scale).toBe('brand-tertiary');
  });

  it('lifts a dark brand in dark mode and keeps a light one', () => {
    const navy = generateTheme(withBrand('#0b1f4b'));
    expect(navy.roles.dark.primary.reference?.step).toBe('400');
    const yellow = generateTheme(withBrand('#fde047'));
    expect(yellow.roles.dark.primary.reference?.step).toBe(yellow.brand.step);
  });

  it('warns when the primary fill disappears into the background', () => {
    const theme = generateTheme(withBrand('#ffffff'));
    expect(theme.notes.some((note) => note.includes('will not stand out'))).toBe(true);
    expect(theme.roles.light.primary.color.l).toBe(1);
  });

  it('notes a brand with no hue', () => {
    expect(generateTheme(withBrand('#808080')).notes.some((note) => note.includes('no hue'))).toBe(
      true,
    );
  });
});

describe('the configuration boundary', () => {
  it('throws a readable message for a bad brand color', () => {
    expect(() => generateTheme(withBrand('banana'))).toThrow(/brand: Color must be a hex color/);
  });

  it('throws for out-of-range numbers instead of producing NaN', () => {
    expect(() => generateTheme({ ...defaultConfiguration, radius: Number.NaN })).toThrow(/radius/);
    expect(() =>
      generateTheme({ ...defaultConfiguration, typeScale: { baseSize: 1, ratio: 9 } }),
    ).toThrow(/Scale ratio/);
  });

  it('returns the message from safeGenerateTheme', () => {
    const result = safeGenerateTheme({ ...defaultConfiguration, neutralTint: 4 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.message).toContain('Neutral tint');
    expect(safeGenerateTheme(defaultConfiguration).success).toBe(true);
    expect(safeGenerateTheme(null).success).toBe(false);
  });
});
