import { describe, expect, it } from 'vitest';

import {
  embeddedSourceMarker,
  parseEmbeddedSourceMarker,
} from '@stevekinney/markdown/obsidian-embedded-source-marker';

describe('embedded source marker', () => {
  it.each([
    'writing/plain.md',
    'courses/with space/Lesson One.md',
    'writing/café/naïve — dash.md',
    'writing/日本語/ノート.md',
    'writing/a#b?c%d&e.md',
    'writing/--> sneaky.md',
  ])('round-trips %s', (sourcePath) => {
    const marker = embeddedSourceMarker(sourcePath);
    expect(marker).toMatch(/^<!-- obsidian-embedded-source: \S+ -->$/);
    expect(parseEmbeddedSourceMarker(marker)).toBe(sourcePath);
  });

  it('ignores text that is not a marker', () => {
    expect(parseEmbeddedSourceMarker('<!-- another comment -->')).toBeUndefined();
    expect(parseEmbeddedSourceMarker('plain text')).toBeUndefined();
  });
});
