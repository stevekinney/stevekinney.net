import { describe, expect, it } from 'vitest';

import { pickBySlug } from './featured';

describe('pickBySlug', () => {
  const entries = [{ slug: 'first' }, { slug: 'second' }, { slug: 'third' }];

  it('keeps the order of the slugs, not of the entries', () => {
    expect(pickBySlug(entries, ['third', 'first'])).toEqual([{ slug: 'third' }, { slug: 'first' }]);
  });

  it('fails on a slug that no entry has', () => {
    expect(() => pickBySlug(entries, ['first', 'renamed'])).toThrow('"renamed"');
  });
});
