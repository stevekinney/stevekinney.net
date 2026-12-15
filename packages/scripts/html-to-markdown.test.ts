import { expect, test } from 'bun:test';

import { htmlToMarkdown, summarizePage } from './html-to-markdown.ts';

const origin = 'https://stevekinney.com';
const convert = (html: string): string => htmlToMarkdown(html, { origin });

test('converts headings, paragraphs and inline formatting', () => {
  expect(
    convert(
      '<h2>Title</h2><p>One <strong>bold</strong> and <em>soft</em> with <code>code</code>.</p>',
    ),
  ).toBe('## Title\n\nOne **bold** and _soft_ with `code`.');
});

test('gives root-relative links and images the origin and leaves other targets alone', () => {
  expect(
    convert(
      '<p><a href="/privacy">p</a> <a href="#top">t</a> <a href="https://example.com/x">e</a> <img src="/a.png" alt="A"></p>',
    ),
  ).toBe(`[p](${origin}/privacy) [t](#top) [e](https://example.com/x) ![A](${origin}/a.png)`);
});

test('converts lists, nested lists, code blocks and quotes', () => {
  expect(convert('<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>')).toBe('- a\n- b\n  - c');
  expect(convert('<ol><li>a</li><li>b</li></ol>')).toBe('1. a\n2. b');
  expect(convert('<pre><code class="language-ts">const a = 1;\n</code></pre>')).toBe(
    '```ts\nconst a = 1;\n```',
  );
  expect(convert('<blockquote><p>Quote</p></blockquote>')).toBe('> Quote');
});

test('converts tables', () => {
  expect(
    convert(
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    ),
  ).toBe('| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('drops what an agent cannot use', () => {
  expect(
    convert(
      '<p>Keep</p><script>alert(1)</script><style>p{}</style><svg><title>x</title></svg><button>Go</button><div hidden>no</div><div aria-hidden="true">no</div><nav>menu</nav>',
    ),
  ).toBe('Keep');
});

test('summarizes a built page from its head and main', () => {
  const summary = summarizePage(
    `<html><head><title>Privacy | Steve Kinney</title><meta name="description" content="What we collect."><link rel="canonical" href="${origin}/privacy"></head><body><header>Site</header><main><h1>Privacy Policy</h1><p>Text <a href="/terms">terms</a>.</p></main></body></html>`,
    { origin },
  );

  expect(summary).toEqual({
    title: 'Privacy Policy',
    description: 'What we collect.',
    canonical: `${origin}/privacy`,
    markdown: `Text [terms](${origin}/terms).`,
  });
});

test('returns null for a page with no main element', () => {
  expect(summarizePage('<html><body><p>x</p></body></html>', { origin })).toBeNull();
});
