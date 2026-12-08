import { describe, expect, it } from 'vitest';

import {
  colorFromHex,
  colorToHex,
  colorToRgb255,
  compositeOver,
  contrastRatio,
  createColor,
  formatHex,
  formatNumber,
  formatOklch,
  gamutMapOklch,
  hexToOklch,
  isOklchInGamut,
  linearRgbToOklch,
  normalizeHex,
  oklchToHex,
  parseHex,
  relativeLuminance,
  rgb255ToLinear,
} from './color-math';

// A small deterministic generator, so a failure names a reproducible input.
const seededRandom = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

describe('hex parsing and formatting', () => {
  it('parses three and six digit hex, with or without the hash, in either case', () => {
    expect(parseHex('#ff0000')).toEqual({ red: 255, green: 0, blue: 0 });
    expect(parseHex('0B1F4B')).toEqual({ red: 11, green: 31, blue: 75 });
    expect(parseHex('#fa0')).toEqual({ red: 255, green: 170, blue: 0 });
  });

  it('rejects anything that is not hex', () => {
    for (const input of ['', '#ff00', '#ggg', 'red', '#ff00000', 'oklch(1 0 0)']) {
      expect(parseHex(input)).toBeNull();
      expect(normalizeHex(input)).toBeNull();
    }
  });

  it('normalizes to lowercase six digits', () => {
    expect(normalizeHex(' #ABC ')).toBe('#aabbcc');
    expect(formatHex({ red: 1, green: 2, blue: 255 })).toBe('#0102ff');
  });
});

describe('OKLCH conversion', () => {
  it('matches reference values for the sRGB primaries, white, and black', () => {
    const red = hexToOklch('#ff0000');
    expect(red?.l).toBeCloseTo(0.628, 3);
    expect(red?.c).toBeCloseTo(0.2577, 3);
    expect(red?.h).toBeCloseTo(29.23, 1);

    const green = hexToOklch('#00ff00');
    expect(green?.l).toBeCloseTo(0.8664, 3);
    expect(green?.c).toBeCloseTo(0.2948, 3);
    expect(green?.h).toBeCloseTo(142.5, 0);

    const blue = hexToOklch('#0000ff');
    expect(blue?.l).toBeCloseTo(0.452, 3);
    expect(blue?.c).toBeCloseTo(0.3132, 3);
    expect(blue?.h).toBeCloseTo(264.05, 1);
  });

  it('puts white at lightness 1 and black at lightness 0, both without chroma', () => {
    const white = hexToOklch('#ffffff');
    expect(white?.l).toBeCloseTo(1, 6);
    expect(white?.c).toBeLessThan(1e-6);
    const black = hexToOklch('#000000');
    expect(black?.l).toBe(0);
    expect(black?.c).toBe(0);
  });

  it('round-trips random sRGB colors through OKLCH to the same hex', () => {
    const random = seededRandom(42);
    for (let index = 0; index < 500; index += 1) {
      const hex = formatHex({
        red: Math.floor(random() * 256),
        green: Math.floor(random() * 256),
        blue: Math.floor(random() * 256),
      });
      const oklch = hexToOklch(hex);
      expect(oklch).not.toBeNull();
      expect(oklchToHex(oklch!), hex).toBe(hex);
    }
  });

  it('keeps the exact hex of the stored color for every random input', () => {
    const random = seededRandom(7);
    for (let index = 0; index < 500; index += 1) {
      const hex = formatHex({
        red: Math.floor(random() * 256),
        green: Math.floor(random() * 256),
        blue: Math.floor(random() * 256),
      });
      expect(colorToHex(colorFromHex(hex)!), hex).toBe(hex);
    }
  });

  it('survives printing: the rounded oklch() string parses back to the same hex', () => {
    const random = seededRandom(99);
    for (let index = 0; index < 300; index += 1) {
      const hex = formatHex({
        red: Math.floor(random() * 256),
        green: Math.floor(random() * 256),
        blue: Math.floor(random() * 256),
      });
      const printed = formatOklch(colorFromHex(hex)!);
      const match = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(printed);
      expect(match, printed).not.toBeNull();
      const reparsed = { l: Number(match![1]), c: Number(match![2]), h: Number(match![3]) };
      expect(oklchToHex(reparsed), `${hex} ${printed}`).toBe(hex);
    }
  });
});

describe('gamut mapping', () => {
  it('always yields a color inside sRGB with a valid six-digit hex', () => {
    const random = seededRandom(2026);
    for (let index = 0; index < 1000; index += 1) {
      const wild = { l: random() * 1.2 - 0.1, c: random() * 0.6, h: random() * 720 - 180 };
      const mapped = gamutMapOklch(wild);
      expect(isOklchInGamut(mapped), JSON.stringify(wild)).toBe(true);
      const color = createColor(wild.l, wild.c, wild.h);
      expect(isOklchInGamut(color), JSON.stringify(wild)).toBe(true);
      expect(colorToHex(color)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keeps lightness and hue and only reduces chroma', () => {
    const mapped = gamutMapOklch({ l: 0.7, c: 0.4, h: 150 });
    expect(mapped.l).toBe(0.7);
    expect(mapped.h).toBe(150);
    expect(mapped.c).toBeLessThan(0.4);
    expect(mapped.c).toBeGreaterThan(0.1);
  });

  it('leaves a color that is already inside the gamut alone', () => {
    expect(gamutMapOklch({ l: 0.5, c: 0.05, h: 200 })).toEqual({ l: 0.5, c: 0.05, h: 200 });
  });

  it('collapses lightness at or past the ends to black and white', () => {
    expect(gamutMapOklch({ l: 1.2, c: 0.3, h: 10 })).toEqual({ l: 1, c: 0, h: 0 });
    expect(gamutMapOklch({ l: -0.2, c: 0.3, h: 10 })).toEqual({ l: 0, c: 0, h: 0 });
  });

  it('gives an achromatic color the hue zero', () => {
    expect(colorFromHex('#808080')).toMatchObject({ c: 0, h: 0 });
  });
});

describe('formatting', () => {
  it('prints three or four decimals and drops trailing zeros', () => {
    expect(formatNumber(0.5, 4)).toBe('0.5');
    expect(formatNumber(0.2577, 4)).toBe('0.2577');
    expect(formatNumber(-0.00001, 4)).toBe('0');
    expect(formatOklch(createColor(0.205, 0, 0))).toBe('oklch(0.205 0 0)');
    expect(formatOklch(colorFromHex('#ff0000')!)).toBe('oklch(0.628 0.2577 29.23)');
    expect(formatOklch(createColor(1, 0, 0, 0.1))).toBe('oklch(1 0 0 / 10%)');
    expect(formatOklch(createColor(1, 0, 0, 0.15))).toBe('oklch(1 0 0 / 15%)');
  });
});

describe('WCAG contrast', () => {
  it('measures black on white as 21:1', () => {
    expect(contrastRatio(createColor(0, 0, 0), createColor(1, 0, 0))).toBeCloseTo(21, 5);
  });

  it('reports 1:1 for a color against itself', () => {
    const color = colorFromHex('#4f46e5')!;
    expect(contrastRatio(color, color)).toBeCloseTo(1, 8);
  });

  it('matches the published ratio for #767676 on white (4.54:1)', () => {
    const ratio = contrastRatio(colorFromHex('#767676')!, colorFromHex('#ffffff')!);
    expect(ratio).toBeCloseTo(4.54, 2);
  });

  it('computes relative luminance from the WCAG weights', () => {
    expect(relativeLuminance({ red: 255, green: 255, blue: 255 })).toBeCloseTo(1, 8);
    expect(relativeLuminance({ red: 255, green: 0, blue: 0 })).toBeCloseTo(0.2126, 4);
    expect(relativeLuminance({ red: 0, green: 0, blue: 0 })).toBe(0);
  });

  it('lays a translucent color over its backdrop before measuring', () => {
    const background = createColor(0.145, 0, 0);
    const border = createColor(1, 0, 0, 0.1);
    const flattened = compositeOver(border, background);
    expect(flattened.red).toBeGreaterThan(colorToRgb255(background).red);
    expect(contrastRatio(border, background)).toBeGreaterThan(1);
    expect(contrastRatio(border, background)).toBeLessThan(1.5);
  });

  it('round-trips through linear sRGB', () => {
    const oklch = linearRgbToOklch(rgb255ToLinear({ red: 79, green: 70, blue: 229 }));
    expect(oklchToHex(oklch)).toBe('#4f46e5');
  });
});
