import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import { generateTheme } from './generate-theme';
import { buildOutputFiles, outputFileIds } from './output-files';

const theme = generateTheme(defaultConfiguration);

describe('buildOutputFiles', () => {
  const files = buildOutputFiles(theme, {});

  it('lists the stylesheet and the token files and agent brief in picker order', () => {
    expect(files.map((file) => file.id)).toEqual([...outputFileIds]);
    expect(files.map((file) => file.fileName)).toEqual([
      'app.css',
      'primitives.tokens.json',
      'light.tokens.json',
      'dark.tokens.json',
      'theme.resolver.json',
      'theme-brief.md',
    ]);
  });

  it('gives every file content, a type, and a destination', () => {
    for (const file of files) {
      expect(file.content.length).toBeGreaterThan(0);
      expect(file.mimeType).not.toBe('');
      expect(file.destination).not.toBe('');
    }
  });

  it('serves token files as design-tokens+json and the resolver as plain json', () => {
    const byId = Object.fromEntries(files.map((file) => [file.id, file]));

    expect(byId.primitives.mimeType).toBe('application/design-tokens+json');
    expect(byId.resolver.mimeType).toBe('application/json');
    expect(byId.stylesheet.mimeType).toBe('text/css');
  });

  it('keeps the agent brief short and names a contrast problem when it finds one', () => {
    const problematic = generateTheme({ ...defaultConfiguration, brand: '#4f46e5' });
    const brief = buildOutputFiles(problematic, {}).find(({ id }) => id === 'brief');

    expect(brief?.content.length).toBeLessThan(5000);
    expect(brief?.content).toContain('shadcn/ui Nova');
    expect(brief?.content).toContain('Nova primary button on hover');
    expect(brief?.content).toContain('4.01:1');
  });

  it('passes the stylesheet options through', () => {
    const withNamed = buildOutputFiles(theme, { includeNamedPalette: true })[0].content;

    expect(withNamed).toContain('--color-red-500');
    expect(files[0].content).not.toContain('--color-red-500');
  });
});
