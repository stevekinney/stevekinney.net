import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { escapesRoot } from '@stevekinney/utilities/path-containment';

describe('escapesRoot', () => {
  it('flags parent segments and absolute paths', () => {
    expect(escapesRoot('..')).toBe(true);
    expect(escapesRoot(path.join('..', 'sibling', 'file.png'))).toBe(true);
    expect(escapesRoot(path.resolve('/elsewhere'))).toBe(true);
  });

  it('keeps names that merely begin with two dots inside the root', () => {
    expect(escapesRoot('..hidden')).toBe(false);
    expect(escapesRoot(path.join('..hidden', 'file.png'))).toBe(false);
    expect(escapesRoot('..')).toBe(true);
  });

  it('keeps ordinary relative paths inside the root', () => {
    expect(escapesRoot('')).toBe(false);
    expect(escapesRoot(path.join('writing', 'post.md'))).toBe(false);
  });
});
