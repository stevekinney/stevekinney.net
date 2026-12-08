import { describe, expect, it } from 'vitest';

import { causeLabel } from './analysis';
import { defaultRules, UNCLASSIFIED } from './rules';

describe('causeLabel', () => {
  it.each([
    ['floor: missing tool', 'missing tool'],
    ['floor: CLI mismatch', 'CLI mismatch'],
    ['floor or task (ask)', 'check the examples'],
    ['harness', 'refused before it ran'],
    [UNCLASSIFIED, 'no rule matched'],
  ])('labels %s as %s', (category, label) => {
    expect(causeLabel(category)).toBe(label);
  });

  it('never shows internal wording or repeats the verdict word', () => {
    for (const category of [...defaultRules.map((rule) => rule.category), UNCLASSIFIED]) {
      const label = causeLabel(category);

      expect(label).not.toMatch(/\(ask\)|unclassified/i);
      expect(label.toLowerCase()).not.toBe(category.toLowerCase());
      expect(label.toLowerCase()).not.toMatch(/^(floor|harness|task)\b/);
    }
  });
});
