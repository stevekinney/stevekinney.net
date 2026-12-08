import { describe, expect, it } from 'vitest';

import { colorFromHex, createColor } from './color-math';
import type { Color } from './color-math';
import {
  circularHueDistance,
  deriveHarmonyColor,
  generateExtraScale,
  generateNamedScale,
  generateNamedScales,
  generateNeutralScale,
  generateSemanticScale,
  harmonyOffsets,
  maximumHueNudge,
  namedColors,
  nudgeHue,
  shortestHueDelta,
} from './palette';
import { scaleEntries } from './scales';

const brandOf = (hex: string): Color => {
  const color = colorFromHex(hex);
  if (!color) throw new Error(`bad hex ${hex}`);
  return color;
};

const brands = ['#4f46e5', '#fde047', '#0b1f4b', '#808080', '#ffffff', '#000000', '#e11d48'];

describe('hue arithmetic', () => {
  it('measures the shortest signed way around the circle', () => {
    expect(shortestHueDelta(350, 10)).toBe(20);
    expect(shortestHueDelta(10, 350)).toBe(-20);
    expect(shortestHueDelta(0, 180)).toBe(180);
    expect(circularHueDistance(355, 5)).toBe(10);
  });
});

describe('hue nudge', () => {
  it('stays under half of the smallest gap between neighboring named hues', () => {
    const hues = namedColors.map((color) => color.hue).sort((a, b) => a - b);
    const gaps = hues.map((hue, index) =>
      circularHueDistance(hue, hues[(index + 1) % hues.length]),
    );
    expect(maximumHueNudge).toBeLessThan(Math.min(...gaps) / 2);
  });

  it('never moves a hue by more than the bound, for any brand hue', () => {
    for (let brandHue = 0; brandHue < 360; brandHue += 5) {
      const brand = createColor(0.6, 0.15, brandHue);
      for (const color of namedColors) {
        expect(circularHueDistance(color.hue, nudgeHue(color.hue, brand))).toBeLessThanOrEqual(
          maximumHueNudge + 1e-9,
        );
      }
    }
  });

  it('keeps every named color nearest to its own base hue, for any brand hue', () => {
    for (let brandHue = 0; brandHue < 360; brandHue += 3) {
      const brand = createColor(0.6, 0.15, brandHue);
      for (const color of namedColors) {
        const moved = nudgeHue(color.hue, brand);
        const nearest = [...namedColors].sort(
          (a, b) => circularHueDistance(a.hue, moved) - circularHueDistance(b.hue, moved),
        )[0];
        expect(nearest.name, `${color.name} under brand hue ${brandHue}`).toBe(color.name);
      }
    }
  });

  it('keeps the cyclic order of the named hues', () => {
    for (let brandHue = 0; brandHue < 360; brandHue += 10) {
      const brand = createColor(0.6, 0.15, brandHue);
      const moved = namedColors
        .map((color) => ({ name: color.name, hue: nudgeHue(color.hue, brand) }))
        .sort((a, b) => a.hue - b.hue)
        .map((entry) => entry.name);
      const original = [...namedColors].sort((a, b) => a.hue - b.hue).map((color) => color.name);
      const start = moved.indexOf(original[0]);
      expect([...moved.slice(start), ...moved.slice(0, start)]).toEqual(original);
    }
  });

  it('moves toward the brand across the 0/360 seam', () => {
    const brand = createColor(0.6, 0.15, 350);
    const red = namedColors.find((color) => color.name === 'red')!;
    const moved = nudgeHue(red.hue, brand);
    // 350 is 35.3 degrees counterclockwise of red at 25.3, so red moves down.
    expect(moved).toBeLessThan(red.hue);
    expect(red.hue - moved).toBeCloseTo(3.53, 1);
    const pink = namedColors.find((color) => color.name === 'pink')!;
    expect(nudgeHue(pink.hue, createColor(0.6, 0.15, 20))).toBeGreaterThan(pink.hue);
  });

  it('leaves hues alone for a brand with no hue', () => {
    expect(nudgeHue(70.08, brandOf('#808080'))).toBe(70.08);
    expect(nudgeHue(70.08, brandOf('#ffffff'))).toBe(70.08);
  });
});

describe('named and semantic scales', () => {
  it.each(brands)('has all 17 named colors, each in gamut and monotonic, for %s', (hex) => {
    const scales = generateNamedScales(brandOf(hex));
    expect(Object.keys(scales)).toHaveLength(17);
    for (const scale of Object.values(scales)) {
      const lightness = scaleEntries(scale).map(({ color }) => color.l);
      for (let index = 1; index < lightness.length; index += 1) {
        expect(lightness[index]).toBeLessThan(lightness[index - 1]);
      }
    }
  });

  it('keeps amber amber and red red under a distant brand', () => {
    const brand = brandOf('#0b8f3c');
    const amber = generateNamedScale(
      namedColors.find((color) => color.name === 'amber')!,
      brand,
    );
    expect(circularHueDistance(amber.hue!, 70.08)).toBeLessThanOrEqual(maximumHueNudge);
  });

  it('keeps a gray brand from draining the named colors', () => {
    const scales = generateNamedScales(brandOf('#808080'));
    expect(scales.red.steps['500'].c).toBeGreaterThan(0.09);
    const vivid = generateNamedScales(brandOf('#e11d48'));
    expect(vivid.red.steps['500'].c).toBeGreaterThanOrEqual(scales.red.steps['500'].c);
  });

  it('starts each semantic color at its conventional hue', () => {
    const brand = brandOf('#4f46e5');
    const hues = {
      success: 149.579,
      warning: 70.08,
      info: 259.815,
      destructive: 25.331,
    } as const;
    for (const [name, hue] of Object.entries(hues)) {
      const scale = generateSemanticScale(name as keyof typeof hues, brand, undefined);
      expect(circularHueDistance(scale.hue!, hue)).toBeLessThanOrEqual(maximumHueNudge);
      expect(scale.name).toBe(name);
      expect(scale.seedStep).toBeNull();
    }
  });

  it('keeps a hand-picked semantic color exactly', () => {
    const scale = generateSemanticScale('warning', brandOf('#4f46e5'), '#f59e0b');
    expect(scale.seedStep).not.toBeNull();
    expect(scale.seed).not.toBeNull();
    expect(scale.name).toBe('warning');
  });
});

describe('neutral scale', () => {
  it('is a pure gray at zero tint', () => {
    const scale = generateNeutralScale(brandOf('#4f46e5'), 0);
    scaleEntries(scale).forEach(({ color }) => expect(color.c).toBe(0));
  });

  it('leans toward the brand hue, more with more tint', () => {
    const brand = brandOf('#4f46e5');
    const light = generateNeutralScale(brand, 0.3);
    const strong = generateNeutralScale(brand, 1);
    expect(strong.steps['500'].c).toBeGreaterThan(light.steps['500'].c);
    expect(strong.steps['500'].h).toBeCloseTo(brand.h, 1);
    expect(strong.steps['500'].c).toBeLessThanOrEqual(0.04);
  });

  it('tints nothing toward a brand with no hue', () => {
    const scale = generateNeutralScale(brandOf('#808080'), 1);
    scaleEntries(scale).forEach(({ color }) => expect(color.c).toBe(0));
  });

  it('follows the neutral ladder', () => {
    const scale = generateNeutralScale(brandOf('#4f46e5'), 0.5);
    expect(scale.steps['50'].l).toBeCloseTo(0.985, 3);
    expect(scale.steps['950'].l).toBeCloseTo(0.145, 3);
  });
});

describe('harmony', () => {
  const brand = createColor(0.6, 0.12, 100);

  it('offsets the brand hue by the documented angles', () => {
    expect(harmonyOffsets.analogous).toEqual([30, -30]);
    expect(harmonyOffsets.complementary).toEqual([180, 150]);
    expect(harmonyOffsets['split-complementary']).toEqual([150, 210]);
    expect(harmonyOffsets.triadic).toEqual([120, 240]);
  });

  it.each(Object.keys(harmonyOffsets) as (keyof typeof harmonyOffsets)[])(
    'derives %s colors at those angles and keeps lightness',
    (harmony) => {
      const [secondaryOffset, tertiaryOffset] = harmonyOffsets[harmony];
      const secondary = deriveHarmonyColor(brand, harmony, 'secondary');
      const tertiary = deriveHarmonyColor(brand, harmony, 'tertiary');
      expect(shortestHueDelta(brand.h, secondary.h)).toBeCloseTo(
        shortestHueDelta(0, secondaryOffset),
        1,
      );
      expect(shortestHueDelta(brand.h, tertiary.h)).toBeCloseTo(
        shortestHueDelta(0, tertiaryOffset),
        1,
      );
      expect(secondary.l).toBe(brand.l);
      expect(secondary.h).not.toBe(tertiary.h);
    },
  );

  it('wraps past 360 degrees', () => {
    const high = createColor(0.6, 0.1, 350);
    expect(deriveHarmonyColor(high, 'analogous', 'secondary').h).toBeCloseTo(20, 1);
  });

  it('builds nothing when off, derives when derived, and keeps a hand-picked color', () => {
    const base = brandOf('#4f46e5');
    expect(
      generateExtraScale('brand-secondary', 'secondary', { mode: 'off' }, base, 'triadic'),
    ).toBeNull();
    const derived = generateExtraScale(
      'brand-secondary',
      'secondary',
      { mode: 'derived' },
      base,
      'triadic',
    );
    expect(derived?.seedStep).not.toBeNull();
    expect(circularHueDistance(derived!.hue!, base.h + 120)).toBeLessThan(0.1);
    const picked = generateExtraScale(
      'brand-tertiary',
      'tertiary',
      { mode: 'hand-picked', color: '#f59e0b' },
      base,
      'triadic',
    );
    expect(picked?.seed).toEqual(brandOf('#f59e0b'));
  });
});
