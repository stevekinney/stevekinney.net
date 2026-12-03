import { describe, expect, it } from 'vitest';

import formatDate from './format-date';

describe('formatDate', () => {
  it('keeps date-only values on their calendar day', () => {
    expect(formatDate('2026-12-03')).toBe('December 3, 2026');
  });
});
