import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import type { Configuration } from './configuration';
import {
  countLines,
  contrastRowDetail,
  contrastVerdict,
  derivedSemanticHex,
  extraColorHex,
  groupContrast,
  previewStyle,
  semanticFillHex,
  summarizeContrast,
  themeAnnouncement,
} from './display';
import { generateTheme } from './generate-theme';

const theme = generateTheme(defaultConfiguration);

describe('previewStyle', () => {
  const style = previewStyle(theme, 'light');

  it('carries the role colors, radius, fonts, spacing, and type scale', () => {
    for (const name of ['--primary:', '--background:', '--radius:', '--font-sans:', '--spacing:']) {
      expect(style).toContain(name);
    }
    expect(style).toContain('--text-base:');
  });

  it('leaves the scale variables out, so the style stays short', () => {
    expect(style).not.toContain('--color-brand-500');
  });

  it('differs between modes', () => {
    expect(previewStyle(theme, 'dark')).not.toBe(style);
  });
});

describe('semantic and extra colors', () => {
  it('reports the derived hex whether or not an override is set', () => {
    const overridden = generateTheme({
      ...defaultConfiguration,
      semanticOverrides: { warning: '#ff0000' },
    });

    expect(semanticFillHex(overridden, 'warning')).toBe('#ff0000');
    expect(derivedSemanticHex(overridden, 'warning')).toBe(derivedSemanticHex(theme, 'warning'));
    expect(derivedSemanticHex(theme, 'warning')).toBe(semanticFillHex(theme, 'warning'));
  });

  it('reads an extra color from its scale, or null when it is off', () => {
    expect(extraColorHex(theme.scales.brandSecondary)).toBeNull();

    const picked = generateTheme({
      ...defaultConfiguration,
      secondary: { mode: 'hand-picked', color: '#f59e0b' },
    });

    expect(extraColorHex(picked.scales.brandSecondary)).toBe('#f59e0b');
  });
});

describe('contrast wording', () => {
  const entries = theme.contrast.light;

  it('counts required passes and advisory shortfalls', () => {
    const summary = summarizeContrast(entries);

    expect(summary.requiredTotal).toBe(entries.filter((entry) => entry.required).length);
    expect(summary.requiredPassing).toBe(summary.requiredTotal);
    expect(summary.advisoryFailing).toBeGreaterThan(0);
  });

  it('says advisory pairs fall short instead of calling them failures', () => {
    const advisory = entries.find((entry) => !entry.required && !entry.passes);

    expect(advisory && contrastVerdict(advisory)).toBe('Falls short');
    expect(contrastVerdict(entries.find((entry) => entry.passes)!)).toBe('Passes');
  });

  it('adds a line under a pair only when it says more than the pair does', () => {
    const detailFor = (foreground: string): string | null | undefined => {
      const entry = entries.find((pair) => pair.foreground === foreground);

      return entry && contrastRowDetail(entry);
    };

    expect(detailFor('foreground')).toBeNull();
    expect(detailFor('chart-1')).toBeNull();
    expect(detailFor('border')).toBeNull();
    expect(detailFor('ring')).toBe('focus ring on the background');
    expect(detailFor('input')).toBe('input border on the background');
  });

  it('leads with the pairs that fall short and keeps every pair', () => {
    const { shortfalls, passing } = groupContrast(entries);

    expect(shortfalls.map((entry) => entry.foreground)).toEqual(['border', 'input']);
    expect(shortfalls.length + passing.length).toBe(entries.length);
    expect(passing.every((entry) => entry.passes)).toBe(true);
  });

  it('puts a failing required pair ahead of an advisory one', () => {
    const [advisory] = groupContrast(entries).shortfalls;
    const required = { ...entries[0], passes: false, required: true };

    expect(groupContrast([advisory, required]).shortfalls).toEqual([required, advisory]);
  });

  it('announces the counts in one sentence', () => {
    expect(
      themeAnnouncement({ requiredPassing: 12, requiredTotal: 12, advisoryFailing: 1 }, 'dark'),
    ).toBe(
      'Theme updated. In dark mode, 12 of 12 required contrast checks pass. 1 advisory pair falls short.',
    );
  });
});

describe('keys the page renders by', () => {
  const configurations = {
    default: defaultConfiguration,
    extras: {
      ...defaultConfiguration,
      secondary: { mode: 'derived' },
      tertiary: { mode: 'hand-picked', color: '#f59e0b' },
    },
    gray: { ...defaultConfiguration, brand: '#808080' },
    pale: { ...defaultConfiguration, brand: '#ffffe0' },
    white: { ...defaultConfiguration, brand: '#ffffff' },
    black: { ...defaultConfiguration, brand: '#000000' },
  } as const;

  it.each(Object.entries(configurations))('are unique for the %s configuration', (_name, input) => {
    const generated = generateTheme(input as Configuration);

    for (const mode of ['light', 'dark'] as const) {
      const pairs = generated.contrast[mode].map(
        (entry) => `${entry.foreground}-${entry.background}`,
      );

      expect(new Set(pairs).size).toBe(pairs.length);
    }
    const scaleNames = generated.scaleList.map((scale) => scale.name);

    expect(new Set(scaleNames).size).toBe(scaleNames.length);
  });
});

describe('countLines', () => {
  it('counts a last line with or without a final newline', () => {
    expect(countLines('')).toBe(0);
    expect(countLines('one')).toBe(1);
    expect(countLines('one\n')).toBe(1);
    expect(countLines('one\ntwo')).toBe(2);
    expect(countLines('one\ntwo\n')).toBe(2);
  });
});
