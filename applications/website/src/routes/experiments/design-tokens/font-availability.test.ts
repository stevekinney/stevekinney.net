import { describe, expect, it } from 'vitest';

import { familyNames, fontFallbacks } from './font-availability';

const installed =
  (...families: string[]) =>
  (family: string): boolean =>
    families.includes(family);

describe('familyNames', () => {
  it('splits a list and drops the quotes', () => {
    expect(familyNames(`'Geist Variable', "Helvetica Neue", sans-serif`)).toEqual([
      'Geist Variable',
      'Helvetica Neue',
      'sans-serif',
    ]);
  });

  it('ignores empty entries', () => {
    expect(familyNames('Inter, , sans-serif,')).toEqual(['Inter', 'sans-serif']);
  });
});

describe('fontFallbacks', () => {
  it('names a missing first choice and the family shown in its place', () => {
    expect(fontFallbacks([`'Geist Variable', sans-serif`], installed())).toEqual([
      { family: 'Geist Variable', shown: 'sans-serif' },
    ]);
  });

  it('reports nothing when the first choice is installed', () => {
    expect(fontFallbacks([`'Geist Variable', sans-serif`], installed('Geist Variable'))).toEqual(
      [],
    );
  });

  it('reports nothing for a list that starts with a generic keyword', () => {
    expect(fontFallbacks(['ui-monospace, SFMono-Regular, monospace'], installed())).toEqual([]);
  });

  it('skips later families the device also lacks', () => {
    expect(fontFallbacks(['Inter, Roboto, Arial, sans-serif'], installed('Arial'))).toEqual([
      { family: 'Inter', shown: 'Arial' },
    ]);
  });

  it('says so when the list has nothing else to offer', () => {
    expect(fontFallbacks(['Inter'], installed())).toEqual([
      { family: 'Inter', shown: 'the browser’s default font' },
    ]);
  });

  it('reports a family once when two roles share it', () => {
    const list = `'Geist Variable', sans-serif`;

    expect(fontFallbacks([list, list, 'ui-monospace, monospace'], installed())).toHaveLength(1);
  });
});
