import { describe, expect, it } from 'vitest';

import { MAX_ROWS } from './compare';
import { describePaste, parseTimings, pasteFailed } from './parse-timings';

describe('parsing pasted timings', () => {
  it('reads tab-separated spreadsheet rows', () => {
    expect(parseTimings('40\t35\n55\t46').rows).toEqual([
      { a: '40', b: '35' },
      { a: '55', b: '46' },
    ]);
  });

  it('reads commas, semicolons and spaces', () => {
    expect(parseTimings('40,35').rows).toEqual([{ a: '40', b: '35' }]);
    expect(parseTimings('40;35').rows).toEqual([{ a: '40', b: '35' }]);
    expect(parseTimings('40   35').rows).toEqual([{ a: '40', b: '35' }]);
  });

  it('tolerates Windows line endings and blank lines', () => {
    expect(parseTimings('40,35\r\n\r\n55,46\r\n').rows).toEqual([
      { a: '40', b: '35' },
      { a: '55', b: '46' },
    ]);
  });

  it('skips a header row, and says so', () => {
    const pasted = parseTimings('A (usual)\tB (new)\n40\t35');

    expect(pasted.skippedHeader).toBe(true);
    expect(pasted.rows).toEqual([{ a: '40', b: '35' }]);
  });

  it('keeps a lone line even when it is text, so the grid can say what it could not read', () => {
    const pasted = parseTimings('abc def');

    expect(pasted.skippedHeader).toBe(false);
    expect(pasted.rows).toEqual([{ a: 'abc', b: 'def' }]);
  });

  it('leaves an empty spreadsheet cell blank without shifting the column', () => {
    expect(parseTimings('40\t\n\t35').rows).toEqual([
      { a: '40', b: '' },
      { a: '', b: '35' },
    ]);
  });

  it('keeps a blank B blank when a task name leads, instead of taking the name for A', () => {
    const pasted = parseTimings('Task\tA\tB\n1\t40\t\n2\t55\t46');

    expect(pasted.skippedHeader).toBe(true);
    expect(pasted.rows).toEqual([
      { a: '40', b: '' },
      { a: '55', b: '46' },
    ]);
    expect(parseTimings('Task;A;B\n1;40;\n2;55;46').rows).toEqual(pasted.rows);
  });

  it('reads a row with only a task name as a task with no timings', () => {
    expect(parseTimings('login\t40\t35\nsearch\t\t\nexport\t20\t18').rows).toEqual([
      { a: '40', b: '35' },
      { a: '', b: '' },
      { a: '20', b: '18' },
    ]);
  });

  it('puts a single value in A', () => {
    expect(parseTimings('40\n55').rows).toEqual([
      { a: '40', b: '' },
      { a: '55', b: '' },
    ]);
  });

  it('uses the last two columns when a task name leads', () => {
    expect(parseTimings('login bug\t40\t35').rows).toEqual([{ a: '40', b: '35' }]);
  });

  it('strips units and reads a decimal comma between tabs', () => {
    expect(parseTimings('40 min\t35m').rows).toEqual([{ a: '40', b: '35' }]);
    expect(parseTimings('7,5\t6,25').rows).toEqual([{ a: '7.5', b: '6.25' }]);
  });

  it('keeps an unreadable cell as typed', () => {
    expect(parseTimings('40\tabc\n55\t46').rows[0]).toEqual({ a: '40', b: 'abc' });
  });

  it('stops at the grid limit and counts the lines it dropped', () => {
    const text = Array.from({ length: MAX_ROWS + 3 }, (_, index) => `${index + 1}\t1`).join('\n');
    const pasted = parseTimings(text);

    expect(pasted.rows).toHaveLength(MAX_ROWS);
    expect(pasted.droppedLines).toBe(3);
  });

  it('returns nothing for empty text', () => {
    expect(parseTimings('  \n\n').rows).toEqual([]);
  });
});

describe('describing a paste', () => {
  it('says why nothing was read', () => {
    expect(describePaste(parseTimings(''))).toContain('Couldn’t read any timings');
  });

  it('fails a paste where no line held a number, and says the grid was left alone', () => {
    const pasted = parseTimings('task one\tslow\ntask two\tfast');

    expect(pasted.rows.length).toBeGreaterThan(0);
    expect(pasteFailed(pasted)).toBe(true);
    expect(describePaste(pasted)).toBe(
      'None of that reads as a number of minutes, so the grid was left as it was. Paste one task per line, A then B, separated by a tab, comma or space.',
    );
  });

  it('does not fail a paste that held at least one number', () => {
    expect(pasteFailed(parseTimings('40\t35'))).toBe(false);
    expect(pasteFailed(parseTimings('40\tslow'))).toBe(false);
    expect(pasteFailed(parseTimings(''))).toBe(true);
  });

  it('says how many filled rows have a cell it could not read', () => {
    expect(describePaste(parseTimings('40\t35\n55\tfast\n30\t26'))).toBe(
      'Filled 3 tasks from your paste. 1 of them has a cell that isn’t a number of minutes, marked in the grid.',
    );
    expect(describePaste(parseTimings('40\tslow\n55\tfast\n30\t26'))).toBe(
      'Filled 3 tasks from your paste. 2 of them have a cell that isn’t a number of minutes, marked in the grid.',
    );
    expect(describePaste(parseTimings('40\tslow'))).toBe(
      'Filled 1 task from your paste. One of its cells isn’t a number of minutes, marked in the grid.',
    );
  });

  it('counts tasks and mentions the header and dropped lines', () => {
    const text = ['A,B', ...Array.from({ length: MAX_ROWS + 1 }, () => '1,2')].join('\n');

    expect(describePaste(parseTimings(text))).toBe(
      `Filled ${MAX_ROWS} tasks from your paste. The header row was skipped. 1 line was left out because the grid holds ${MAX_ROWS}.`,
    );
  });

  it('reads space-separated values that each carry a unit', () => {
    expect(parseTimings('40 min 35 min\n50 min 44 min').rows).toEqual([
      { a: '40', b: '35' },
      { a: '50', b: '44' },
    ]);
  });

  it('ignores a trailing tab instead of counting it as a column', () => {
    expect(parseTimings('40\t35\t\n50\t44\t').rows).toEqual([
      { a: '40', b: '35' },
      { a: '50', b: '44' },
    ]);
  });

  it('reads space-separated decimal commas', () => {
    expect(parseTimings('12,5 13,5\n10,0 9,0').rows).toEqual([
      { a: '12.5', b: '13.5' },
      { a: '10.0', b: '9.0' },
    ]);
  });
});
