import { describe, expect, it } from 'vitest';
import {
  extractAnnotations,
  highlightCodeBlock,
  injectAnnotations,
  injectPlainTextAnnotations,
  parseTitle,
  renderAnnotationHtml,
} from './code-block';

describe('code annotations', () => {
  it('renders backtick-delimited segments as inline code', () => {
    expect(renderAnnotationHtml('Use `s3:GetObject` on `arn:aws:s3:::bucket/*`.')).toBe(
      'Use <code>s3:GetObject</code> on <code>arn:aws:s3:::bucket/*</code>.',
    );
  });

  it('escapes unsafe text while preserving inline code markup', () => {
    expect(renderAnnotationHtml('Avoid <script> and use `<b>` instead.')).toBe(
      'Avoid &lt;script&gt; and use <code>&lt;b&gt;</code> instead.',
    );
  });

  it('injects rendered annotations after the matching code line', () => {
    const { cleanedCode, annotations } = extractAnnotations(
      "const action = 's3:GetObject';\n// [!note Use `s3:GetObject` on `arn:aws:s3:::bucket/*`.]",
    );

    expect(cleanedCode).toBe("const action = 's3:GetObject';");

    const html = `<pre><code><span class="line">const action = 's3:GetObject';</span></code></pre>`;

    expect(injectAnnotations(html, annotations)).toBe(
      `<pre><code><span class="line">const action = 's3:GetObject';</span><span class="code-annotation"><span class="code-annotation-indicator">Note</span> Use <code>s3:GetObject</code> on <code>arn:aws:s3:::bucket/*</code>.</span></code></pre>`,
    );
  });
});

describe('parseTitle', () => {
  it('returns no title and an empty remainder without a metastring', () => {
    expect(parseTitle(undefined)).toEqual({ title: null, remaining: '' });
    expect(parseTitle(null)).toEqual({ title: null, remaining: '' });
    expect(parseTitle('')).toEqual({ title: null, remaining: '' });
  });

  it('trims a metastring that has no title', () => {
    expect(parseTitle('  {1-3} ')).toEqual({ title: null, remaining: '{1-3}' });
  });

  it('removes a title and keeps the rest of the metastring', () => {
    const { title, remaining } = parseTitle('{1-3} title="a b.ts" other');
    expect(title).toBe('a b.ts');
    expect(remaining.split(/\s+/)).toEqual(['{1-3}', 'other']);
  });

  it('does not read a title out of the middle of a word', () => {
    expect(parseTitle('subtitle="x"').title).toBeNull();
  });
});

describe('annotation extraction shortcuts', () => {
  it('returns the code untouched when it has no annotation marker', () => {
    const code = 'const a = 1;\n// not a note\n';
    expect(extractAnnotations(code)).toEqual({ cleanedCode: code, annotations: new Map() });
  });

  it('returns plain text untouched when there are no annotations', () => {
    expect(injectPlainTextAnnotations('a\nb', new Map())).toBe('a\nb');
  });
});

describe('highlightCodeBlock', () => {
  it('treats a missing or empty language as plain text', async () => {
    for (const lang of [undefined, '']) {
      const html = await highlightCodeBlock('a < b', lang, undefined);
      expect(html).toContain('data-language="text"');
      expect(html).toContain('a &lt; b');
    }
  });

  it('escapes the language before it reaches the data-language attribute', async () => {
    const html = await highlightCodeBlock('x', 'a"b{c}<d>', undefined);
    expect(html).toContain('data-language="a&quot;b&#123;c&#125;&lt;d&gt;"');
    expect(html).not.toContain('a"b');
  });

  it('keeps code that mentions tabindex, while still dropping the pre element tab stop', async () => {
    const html = await highlightCodeBlock('press a tabindex="0" to focus', 'markdown', undefined);
    expect(html).toContain('tabindex="0"');
    expect(html).not.toMatch(/<pre[^>]*tabindex/);
  });
});
