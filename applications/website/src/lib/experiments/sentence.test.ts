import { describe, expect, it } from 'vitest';

import { closeSentence, firstSentence, plainMissingValue } from './sentence';

describe('closeSentence', () => {
  it('adds a full stop to text that stops at a word, a bracket, or code', () => {
    expect(closeSentence('Unexpected token (5:9)')).toBe('Unexpected token (5:9).');
    expect(closeSentence('Missing `name`')).toBe('Missing `name`.');
  });

  it('leaves text that already ends a sentence alone', () => {
    expect(closeSentence('Nothing to read.')).toBe('Nothing to read.');
    expect(closeSentence('Is this a script?')).toBe('Is this a script?');
    expect(closeSentence('Still reading…')).toBe('Still reading…');
  });

  it('drops a colon that introduced lines it no longer has', () => {
    expect(closeSentence('Invalid TOML document:  ')).toBe('Invalid TOML document.');
  });

  it('adds nothing to an empty message', () => {
    expect(closeSentence('  ')).toBe('');
  });
});

describe('firstSentence', () => {
  it('keeps the first line of a parser error and ends it', () => {
    expect(firstSentence('Flow sequence must end with a ] at line 1:\n\n  a: [\n     ^')).toBe(
      'Flow sequence must end with a ] at line 1.',
    );
  });

  it('reads so that a second sentence can follow it', () => {
    expect(`${firstSentence('Unterminated string')} Nothing was changed.`).toBe(
      'Unterminated string. Nothing was changed.',
    );
  });
});

describe('plainMissingValue', () => {
  it('says a missing value is missing, and what goes there', () => {
    expect(plainMissingValue('Invalid input: expected string, received undefined')).toBe(
      'missing (it takes text)',
    );
    expect(plainMissingValue('Invalid input: expected number, received undefined')).toBe(
      'missing (it takes a number)',
    );
  });

  it('says only that a value is missing when the schema names no kind a person would know', () => {
    expect(plainMissingValue('Invalid input: expected nonoptional, received undefined')).toBe(
      'missing',
    );
  });

  it('rewrites each missing value inside a longer message', () => {
    expect(
      plainMissingValue(
        'invalid frontmatter — name: Invalid input: expected string, received undefined; description: Invalid input: expected string, received undefined',
      ),
    ).toBe(
      'invalid frontmatter — name: missing (it takes text); description: missing (it takes text)',
    );
  });

  it('leaves every other message as the library wrote it', () => {
    expect(plainMissingValue('Invalid input: expected string, received number')).toBe(
      'Invalid input: expected string, received number',
    );
    expect(plainMissingValue('Unrecognized key: "extra"')).toBe('Unrecognized key: "extra"');
  });
});
