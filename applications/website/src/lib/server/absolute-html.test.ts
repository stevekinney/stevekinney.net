import { describe, expect, it } from 'vitest';

import { absoluteHtml } from './absolute-html';

const page = 'https://stevekinney.com/writing/a-post';

describe('absoluteHtml', () => {
  it('resolves root-relative, fragment and document-relative addresses against the page', () => {
    const html = absoluteHtml(
      '<a href="/courses/testing">a</a><a href="#notes">b</a><a href="other">c</a><img src="/x.png" alt="">',
      page,
    );

    expect(html).toContain('href="https://stevekinney.com/courses/testing"');
    expect(html).toContain('href="https://stevekinney.com/writing/a-post#notes"');
    expect(html).toContain('href="https://stevekinney.com/writing/other"');
    expect(html).toContain('src="https://stevekinney.com/x.png"');
  });

  it('leaves absolute, protocol and data addresses alone', () => {
    const source =
      '<a href="https://example.com/a?b=1&amp;c=2">a</a><a href="mailto:me@example.com">b</a><img src="data:image/png;base64,AAAA">';

    expect(absoluteHtml(source, page)).toBe(source);
  });

  it('resolves a protocol-relative address to https', () => {
    expect(absoluteHtml('<img src="//images.example.com/a.png">', page)).toContain(
      'src="https://images.example.com/a.png"',
    );
  });

  it('resolves every candidate in a srcset and keeps its descriptors', () => {
    const html = absoluteHtml('<source srcset="/a.avif 480w, https://x.test/b.avif 960w">', page);

    expect(html).toContain(
      'srcset="https://stevekinney.com/a.avif 480w, https://x.test/b.avif 960w"',
    );
  });

  it('never touches a code sample that shows an attribute as text', () => {
    const source = '<pre><code>&lt;a href="/docs"&gt;&lt;img src="/x.png"&gt;</code></pre>';

    expect(absoluteHtml(source, page)).toBe(source);
  });

  it('rewrites a tag whose attribute value holds a greater-than sign', () => {
    expect(absoluteHtml('<a title="a > b" href="/docs">x</a>', page)).toBe(
      '<a title="a > b" href="https://stevekinney.com/docs">x</a>',
    );
  });

  it('drops scripts, styles and comments', () => {
    const html = absoluteHtml(
      '<!--[--><p>a</p><script>alert(1)</script><style>p{}</style><!--]-->',
      page,
    );

    expect(html).toBe('<p>a</p>');
  });
});
