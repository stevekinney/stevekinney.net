import { describe, expect, it } from 'vitest';

import {
  compare,
  describeComparison,
  EXAMPLE,
  parseMinutes,
  readGrid,
  reportRows,
} from './compare';

describe('the same five tasks, two designs', () => {
  it('can’t tell them apart when the ten times are treated as different tasks', () => {
    const comparison = compare(EXAMPLE.a, EXAMPLE.b, false)!;
    const text = describeComparison(comparison);

    expect(comparison.kind).toBe('cant-tell');
    expect(comparison.test.difference).toBeCloseTo(7, 10);
    expect(comparison.test.standardError).toBeCloseTo(Math.sqrt(79.3), 10);
    expect(comparison.test.degreesOfFreedom).toBeCloseTo(7.768, 3);
    expect(text.headline).toBe('Can’t tell.');
    expect(text.body).toBe(
      'The data is consistent with anything from B being 13.6 minutes slower to 27.6 minutes faster per task.',
    );
    expect(text.plan).toBe(
      'You’d need about 65 tasks per condition to reliably see a difference this size (7.0 minutes).',
    );
  });

  it('tells them apart when each task is compared with itself', () => {
    const comparison = compare(EXAMPLE.a, EXAMPLE.b, true)!;
    const text = describeComparison(comparison);

    expect(comparison.kind).toBe('distinguishable');
    expect(comparison.test.standardError).toBeCloseTo(1.1402, 4);
    expect(comparison.test.degreesOfFreedom).toBe(4);
    expect(text.body).toBe(
      'B is 3.83–10.17 minutes faster per task than A. The 95% interval leaves out zero.',
    );
    expect(text.plan).toBeNull();
  });
});

describe('verdict language', () => {
  it('describes B as slower when the interval is all below zero', () => {
    const comparison = compare([10, 11, 12], [20, 21, 23], true)!;

    expect(describeComparison(comparison).body).toMatch(
      /^B is .* minutes slower per task than A\./,
    );
  });

  it('needs at least two tasks a side', () => {
    expect(compare([10], [12], false)).toBeNull();
    expect(compare([10], [12], true)).toBeNull();
  });

  it('plans nothing when the two means are identical', () => {
    expect(describeComparison(compare([10, 20], [20, 10], false)!).plan).toBeNull();
  });
});

describe('the typed grid', () => {
  it('reads blanks as null and anything else that isn’t minutes as invalid', () => {
    expect(parseMinutes(' 42 ')).toBe(42);
    expect(parseMinutes('')).toBeNull();
    expect(parseMinutes('soon')).toBeUndefined();
    expect(parseMinutes('-3')).toBeUndefined();
  });

  it('keeps only complete rows when paired, and every number when not', () => {
    const rows = [
      { a: '40', b: '35' },
      { a: '55', b: '' },
      { a: '', b: '26' },
      { a: '70', b: '60' },
    ];

    expect(readGrid(rows, true)).toEqual({ a: [40, 70], b: [35, 60] });
    expect(readGrid(rows, false)).toEqual({ a: [40, 55, 70], b: [35, 26, 60] });
  });
});

describe('a plan for a "can’t tell" verdict', () => {
  it('asks for more tasks than were already collected', () => {
    const comparison = compare([11, 12, 13], [10, 10, 10], true)!;

    expect(comparison.kind).toBe('cant-tell');
    expect(comparison.tasks).toBeGreaterThan(3);
  });
});

describe('data with no spread', () => {
  it('doesn’t claim a verdict from a zero-width interval', () => {
    const paired = compare([40, 30], [35, 25], true)!;
    const unpaired = compare([40, 40], [35, 35], false)!;

    for (const comparison of [paired, unpaired]) {
      const text = describeComparison(comparison);

      expect(comparison.kind).toBe('cant-tell');
      expect(text.body).not.toContain('5–5');
      expect(text.body).toContain('no spread');
    }
  });
});

describe('the row report', () => {
  it('counts the tasks the verdict uses out of those typed', () => {
    const rows = [
      { a: '40', b: '35' },
      { a: '55', b: '' },
      { a: '', b: '' },
      { a: '30', b: '26' },
    ];

    const report = reportRows(rows, true);

    expect(report.summary).toBe('Using 2 of 3 tasks.');
    expect(report.notes[1]).toBe('Task 2: missing B, so this task is left out.');
    expect(report.notes[2]).toBeNull();
  });

  it('names the cell that isn’t a number of minutes', () => {
    const report = reportRows([{ a: '40 min', b: '35' }], true);

    expect(report.notes[0]).toContain('Task 1: A needs a number of minutes');
    expect(report.summary).toBe('Using 0 of 1 task.');
  });

  it('says what an unreadable time costs: the task when paired, only that time when not', () => {
    const rows = [{ a: '40 min', b: '35' }];

    expect(reportRows(rows, true).notes[0]).toBe(
      'Task 1: A needs a number of minutes, like 12 or 7.5, so this task is left out.',
    );

    const unpaired = reportRows(rows, false);
    expect(unpaired.notes[0]).toBe(
      'Task 1: A needs a number of minutes, like 12 or 7.5, so that time is left out.',
    );
    expect(unpaired.summary).toBe('Using 0 times for A and 1 for B.');
    expect(reportRows([{ a: 'x', b: 'y' }], false).notes[0]).toContain(
      'A and B need a number of minutes, like 12 or 7.5, so those times are left out.',
    );
  });

  it('reports each side separately when unpaired, and has no summary for an empty grid', () => {
    expect(reportRows([{ a: '40', b: '' }], false).summary).toBe('Using 1 time for A and 0 for B.');
    expect(reportRows([{ a: '', b: '' }], false).summary).toBeNull();
  });
});
