import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { generateTheme } from './generate-theme';
import {
  addedRoleNames,
  chartScales,
  previewOnlyRoleNames,
  roleDescriptions,
  roleNames,
  shadcnRoleNames,
} from './roles';

describe('role names', () => {
  it('lists the shadcn variables, the added colors, and the preview-only role once each', () => {
    expect(new Set(roleNames).size).toBe(roleNames.length);
    expect(shadcnRoleNames).toHaveLength(31);
    expect(addedRoleNames).toEqual([
      'success',
      'success-foreground',
      'warning',
      'warning-foreground',
      'info',
      'info-foreground',
    ]);
    expect(previewOnlyRoleNames).toEqual(['destructive-foreground']);
    expect(shadcnRoleNames).not.toContain('destructive-foreground');
  });

  it('describes every role', () => {
    for (const name of roleNames) expect(roleDescriptions[name].length).toBeGreaterThan(0);
  });
});

describe('chartScales', () => {
  it('starts with the brand colors that are on and fills the rest with distinct hues', () => {
    const plain = chartScales(generateTheme(defaultConfiguration).scales);
    expect(plain).toHaveLength(5);
    expect(plain[0].name).toBe('brand');
    expect(new Set(plain.map((scale) => scale.name)).size).toBe(5);

    const extras = chartScales(
      generateTheme({
        ...defaultConfiguration,
        secondary: { mode: 'derived' },
        tertiary: { mode: 'derived' },
      }).scales,
    );
    expect(extras.slice(0, 3).map((scale) => scale.name)).toEqual([
      'brand',
      'brand-secondary',
      'brand-tertiary',
    ]);
  });

  it('still returns five distinct scales for a brand with no hue', () => {
    const scales = chartScales(generateTheme({ ...defaultConfiguration, brand: '#808080' }).scales);
    expect(new Set(scales.map((scale) => scale.name)).size).toBe(5);
  });
});
