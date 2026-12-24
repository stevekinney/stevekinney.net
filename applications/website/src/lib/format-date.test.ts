import { describe, expect, it } from 'vitest';

import formatDate from './format-date';

describe('formatDate', () => {
  it('keeps date-only values on their calendar day', () => {
    expect(formatDate('2026-12-03')).toBe('December 3, 2026');
  });

  it('shortens the month for a list', () => {
    expect(formatDate('2026-09-27', { short: true })).toBe('Sep 27, 2026');
  });
});
