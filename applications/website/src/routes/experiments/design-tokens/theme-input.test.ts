import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { safeGenerateTheme } from './generate-theme';
import { applyThemeInput, parseColorValue, parseThemeInput } from './theme-input';

const shadcnRoot = `
:root {
  --radius: 0.5rem;
  --background: oklch(1 0 0);
  --primary: oklch(0.205 0 0);
  --destructive: oklch(0.577 0.245 27.325);
}
.dark {
  --primary: oklch(0.922 0 0);
}
`;

describe('parseColorValue', () => {
  it('reads hex, with or without the hash', () => {
    expect(parseColorValue('#0D9')).toBe('#00dd99');
    expect(parseColorValue('0d9488')).toBe('#0d9488');
  });

  it('reads oklch with a fraction or a percentage', () => {
    expect(parseColorValue('oklch(1 0 0)')).toBe('#ffffff');
    expect(parseColorValue('oklch(100% 0 0)')).toBe('#ffffff');
    expect(parseColorValue('oklch(0 0 0 / 50%)')).toBe('#000000');
  });

  it('reads rgb in both syntaxes and hsl with or without the function', () => {
    expect(parseColorValue('rgb(255, 0, 0)')).toBe('#ff0000');
    expect(parseColorValue('rgb(0 128 255)')).toBe('#0080ff');
    expect(parseColorValue('hsl(0 100% 50%)')).toBe('#ff0000');
    expect(parseColorValue('240 100% 50%')).toBe('#0000ff');
  });

  it('returns null for what it cannot read', () => {
    expect(parseColorValue('var(--x)')).toBeNull();
    expect(parseColorValue('banana')).toBeNull();
    expect(parseColorValue('oklch(none 0 0)')).toBeNull();
  });
});

describe('parseThemeInput without --primary', () => {
  it('refuses a custom-property block that has no --primary', () => {
    const result = parseThemeInput(':root { --background: #ffffff; --foreground: #111111; }');
    expect(result.ok).toBe(false);
  });

  it('does not read short hex-like tokens in prose as colors', () => {
    expect(parseThemeInput('Issue #123 and #456 fixed').ok).toBe(false);
    expect(parseThemeInput('#abc #def').ok).toBe(true);
  });
});

describe('parseColorValue hsla', () => {
  it('reads hsla with commas and an alpha value', () => {
    expect(parseColorValue('hsla(0, 100%, 50%, 0.5)')).toBe('#ff0000');
  });
});

describe('parseThemeInput', () => {
  it('takes the brand color, destructive color, and radius from a :root block', () => {
    const result = parseThemeInput(shadcnRoot);

    expect(result).toEqual({
      ok: true,
      patch: {
        brand: expect.stringMatching(/^#[0-9a-f]{6}$/),
        destructive: expect.any(String),
        radius: 0.5,
      },
      found: ['--primary', '--destructive', '--radius'],
    });
  });

  it('uses the first --primary, so the :root block beats .dark', () => {
    const result = parseThemeInput(':root { --primary: #112233; } .dark { --primary: #ffffff; }');

    expect(result).toMatchObject({ ok: true, patch: { brand: '#112233' } });
  });

  it('ignores a commented-out declaration, so it cannot override the one in use', () => {
    const result = parseThemeInput(
      ':root { /* --primary: #ff0000; */ --primary: #0d9488; /* --radius: 2rem; */ }',
    );

    expect(result).toMatchObject({ ok: true, patch: { brand: '#0d9488' }, found: ['--primary'] });
  });

  it('does not take a color from a comment in a list of hex colors', () => {
    expect(parseThemeInput('#0d9488 /* was #ff0000 */ #112233')).toMatchObject({
      ok: true,
      patch: { brand: '#0d9488', secondary: '#112233' },
    });
    expect(parseThemeInput('/* --primary: #ff0000; */').ok).toBe(false);
  });

  it('converts a pixel radius to rem', () => {
    expect(parseThemeInput('--primary: #112233; --radius: 8px;')).toMatchObject({
      patch: { radius: 0.5 },
    });
  });

  it('reads a list of hex colors in any separator, once each', () => {
    const result = parseThemeInput('#0d9488, #F59E0B\n#0d9488 #3b82f6 #ef4444');

    expect(result).toMatchObject({
      ok: true,
      patch: { brand: '#0d9488', secondary: '#f59e0b', tertiary: '#3b82f6' },
    });
  });

  it('says which value it could not read', () => {
    const result = parseThemeInput(':root { --primary: var(--brand); }');

    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain('--primary');
  });

  it('says what it wants when nothing is readable', () => {
    for (const text of ['', '   ', 'just some words']) {
      const result = parseThemeInput(text);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.message).toContain('hex colors');
    }
  });
});

describe('applyThemeInput', () => {
  it('lays the paste over the configuration and the generator accepts it', () => {
    const result = parseThemeInput('#0d9488 #f59e0b');
    if (!result.ok) throw new Error('unreadable');

    const candidate = applyThemeInput(defaultConfiguration, result.patch);

    expect(candidate.brand).toBe('#0d9488');
    expect(candidate.secondary).toEqual({ mode: 'hand-picked', color: '#f59e0b' });
    expect(candidate.tertiary).toEqual({ mode: 'off' });
    expect(safeGenerateTheme(candidate).success).toBe(true);
  });

  it('keeps an existing override the paste does not mention', () => {
    const base = { ...defaultConfiguration, semanticOverrides: { success: '#00aa00' } };
    const candidate = applyThemeInput(base, { brand: '#112233', destructive: '#aa0000' });

    expect(candidate.semanticOverrides).toEqual({ success: '#00aa00', destructive: '#aa0000' });
  });
});
