import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { generateTheme } from './generate-theme';
import { themeVerdict } from './theme-verdict';

describe('themeVerdict', () => {
  it('says the default theme passes and names the next step', () => {
    const verdict = themeVerdict(generateTheme(defaultConfiguration));

    expect(verdict.tone).toBe('good');
    expect(verdict.headline).toBe('Every required contrast check passes in light and dark mode.');
    expect(verdict.detail).toContain('Decorative borders');
    // A headline that says "passes" beside a detail that said "fall short" read as two answers.
    expect(`${verdict.headline} ${verdict.detail}`).not.toMatch(/falls? short/);
    expect(verdict.steps?.[0]).toContain('app.css');
  });

  it('warns that a pale brand color cannot carry primary buttons, and says what to change', () => {
    const verdict = themeVerdict(generateTheme({ ...defaultConfiguration, brand: '#ffff99' }));

    expect(verdict.tone).toBe('caution');
    expect(verdict.headline).toContain('light mode');
    expect(verdict.headline).not.toContain('dark');
    expect(verdict.detail).toContain('needs 3:1');
    expect(verdict.steps?.[0]).toContain('darker brand color');
  });

  it('warns about a button state that fails despite passing at rest', () => {
    const verdict = themeVerdict(generateTheme({ ...defaultConfiguration, brand: '#4f46e5' }));

    expect(verdict.tone).toBe('problem');
    expect(verdict.steps?.join(' ')).toContain('Nova primary button on hover');
  });

  it('changes the answer when the brand color changes', () => {
    const pale = themeVerdict(generateTheme({ ...defaultConfiguration, brand: '#ffffff' }));
    const dark = themeVerdict(generateTheme({ ...defaultConfiguration, brand: '#1e3a8a' }));

    expect(pale.tone).toBe('caution');
    expect(dark.tone).toBe('good');
  });
});
