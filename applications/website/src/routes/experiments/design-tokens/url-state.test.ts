import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import type { Configuration } from './configuration';
import { configurationFromSearch, configurationToSearch, mergeSearch } from './url-state';

const customized: Configuration = {
  brand: '#0d9488',
  harmony: 'triadic',
  secondary: { mode: 'derived' },
  tertiary: { mode: 'hand-picked', color: '#f59e0b' },
  semanticOverrides: { success: '#16a34a', destructive: '#dc2626' },
  neutralTint: 0.2,
  radius: 0.25,
  fonts: {
    sans: "'Inter Variable', system-ui, sans-serif",
    heading: "'Fraunces', Georgia, serif",
    mono: "'JetBrains Mono', monospace",
  },
  typeScale: { baseSize: 1.0625, ratio: 1.25 },
  spacing: 0.3,
};

describe('configurationToSearch', () => {
  it('writes nothing for the defaults, so the address stays clean', () => {
    expect(configurationToSearch(defaultConfiguration)).toBe('');
  });

  it('writes only what differs, with hex colors minus the hash', () => {
    const search = configurationToSearch({ ...defaultConfiguration, brand: '#0d9488', radius: 0 });

    expect(search).toBe('?brand=0d9488&radius=0');
  });
});

describe('configurationFromSearch', () => {
  it('round-trips every setting, including fonts with quotes and commas', () => {
    const result = configurationFromSearch(configurationToSearch(customized));

    expect(result.notice).toBeNull();
    expect(result.recognized).toBe(true);
    expect(result.configuration).toEqual(customized);
  });

  it('gives the defaults and no notice for an empty address', () => {
    const result = configurationFromSearch('');

    expect(result).toEqual({
      configuration: defaultConfiguration,
      notice: null,
      recognized: false,
    });
  });

  it('ignores parameters the page does not read, such as campaign tags', () => {
    const result = configurationFromSearch('?utm_source=newsletter');

    expect(result.recognized).toBe(false);
    expect(result.notice).toBeNull();
  });

  it('accepts a hash and short hex in a link', () => {
    const result = configurationFromSearch('?brand=%23f80');

    expect(result.configuration.brand).toBe('#ff8800');
  });

  it.each([
    ['a color that is not hex', '?brand=teal'],
    ['a radius that is not a number', '?radius=wide'],
    ['an empty number', '?spacing='],
    ['a number out of range', '?size=9'],
    ['an unknown harmony', '?harmony=rainbow'],
    ['a font that could break out of a declaration', '?sans=Inter%3B%20color%3Ared'],
    ['an extra color that is neither derived nor hex', '?secondary=banana'],
  ])('falls back to the defaults with a notice for %s', (_name, search) => {
    const result = configurationFromSearch(search);

    expect(result.configuration).toEqual(defaultConfiguration);
    expect(result.notice).toContain('could not be read');
  });

  it('says what is wrong in sentences, without the settings’ keys', () => {
    expect(configurationFromSearch('?brand=teal').notice).toBe(
      'This link’s settings could not be read, so the defaults are shown. Color must be a hex color such as #4f46e5 (three or six digits).',
    );

    const two = configurationFromSearch('?brand=teal&harmony=rainbow').notice ?? '';

    expect(two).not.toMatch(/\b(brand|harmony): /);
    expect(two).toContain('Color must be a hex color');
    expect(two).toContain('Harmony must be one of');
  });

  it('does not let one good setting survive next to a bad one', () => {
    const result = configurationFromSearch('?brand=0d9488&radius=wide');

    expect(result.configuration.brand).toBe(defaultConfiguration.brand);
  });

  it('turns an extra color off when the link says so', () => {
    expect(configurationFromSearch('?secondary=off').configuration.secondary).toEqual({
      mode: 'off',
    });
  });
});

describe('mergeSearch', () => {
  it('keeps parameters the page does not own', () => {
    const search = mergeSearch('?utm_source=newsletter&brand=ff0000', {
      ...defaultConfiguration,
      radius: 0,
    });

    expect(search).toBe('?utm_source=newsletter&radius=0');
  });

  it('removes every setting once the defaults are back', () => {
    expect(mergeSearch('?brand=ff0000&radius=0', defaultConfiguration)).toBe('');
  });
});
