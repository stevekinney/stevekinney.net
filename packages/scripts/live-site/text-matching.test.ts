import { describe, expect, test } from 'bun:test';
import {
  countH1,
  isExactExtensionless,
  markdownCompanion,
  parseRedirects,
} from './text-matching.ts';

describe('countH1', () => {
  test('counts the page and the main element separately', () => {
    const html =
      '<header><h1 class="a">Wordmark</h1></header>\n<main id="x">\n<h1>Title</h1>\n</main>';
    expect(countH1(html)).toBe('2 1');
  });

  test('strips up to the last main start tag and from the first main end tag', () => {
    const html =
      '<main><h1>a</h1></main><h1>b</h1><main><h1>c</h1><h1 id="d"></h1></main><h1>e</h1>';
    expect(countH1(html)).toBe('5 2');
  });

  test('counts every h1 as inside main when the page has no main', () => {
    expect(countH1('<h1>a</h1><h1 >b</h1><h10>c</h10>')).toBe('2 2');
  });
});

describe('_redirects helpers', () => {
  const rules = parseRedirects(
    ['# comment', '', '/a /b 301', '/a.md /b.md 308', '/c /d', '/c.md /d.md', '/e/ /f 301'].join(
      '\n',
    ),
  );

  test('skips blank and comment lines and defaults nothing itself', () => {
    expect(rules.map((rule) => rule.source)).toEqual(['/a', '/a.md', '/c', '/c.md', '/e/']);
    expect(rules[2]).toEqual({ source: '/c', target: '/d', code: '' });
  });

  test('keeps only exact extensionless sources', () => {
    expect(['/a', '/x:y', '/x/*', '/x.md', '/e/'].filter(isExactExtensionless)).toEqual(['/a']);
  });

  test('finds the Markdown companion, or empty strings when there is none', () => {
    expect(markdownCompanion(rules, '/a')).toEqual({ target: '/b.md', code: '308' });
    expect(markdownCompanion(rules, '/missing')).toEqual({ target: '', code: '' });
  });
});
