import { describe, expect, it } from 'vitest';

import { codeLines, forOfParts, itemName } from './step-wording';

describe('itemName', () => {
  it.each([
    ['file', 'file'],
    ['(file)', 'file'],
    ['(review, file)', 'review'],
    ['({ path, size })', 'item'],
    ['([name, value])', 'item'],
    ['()', 'item'],
    [null, 'item'],
  ])('reads %j as %j', (parameters, name) => {
    expect(itemName(parameters)).toBe(name);
  });
});

describe('forOfParts', () => {
  it('reads the item and the list of a for…of loop', () => {
    expect(forOfParts('for (const issue of open?.issues ?? [])')).toEqual({
      item: 'issue',
      list: 'open?.issues ?? []',
    });
    expect(forOfParts('for (const [name, value] of Object.entries(files))')).toEqual({
      item: 'item',
      list: 'Object.entries(files)',
    });
  });

  it.each([
    'for (let index = 0; index < 3; index += 1)',
    'for await (const part of stream)',
    'for (const key in files)',
    'while (attempts < 3)',
    'files.forEach(…)',
    // Shortened, so its end is missing.
    'for (const issue of [first, second…',
  ])('leaves %j as it is written', (header) => {
    expect(forOfParts(header)).toBeNull();
  });
});

describe('codeLines', () => {
  it('joins the names of object constants that follow each other', () => {
    expect(codeLines(['const FILES = {…}', 'const VERDICT = {…}', 'const bugs = []'])).toEqual([
      'const FILES, VERDICT',
      'const bugs = []',
    ]);
  });

  it('keeps the order of everything else', () => {
    expect(codeLines(['start()', 'const FILES = {…}', 'stop()'])).toEqual([
      'start()',
      'const FILES',
      'stop()',
    ]);
  });
});
