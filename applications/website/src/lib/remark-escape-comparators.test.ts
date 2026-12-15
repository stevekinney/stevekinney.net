import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile, preprocess } from 'svelte/compiler';
import websiteConfig from '../../svelte.config';

/** Run Markdown through the website's real preprocessors, then through the Svelte compiler. */
const render = async (markdown: string): Promise<string> => {
  if (!websiteConfig.preprocess) throw new Error('Expected configured preprocessors.');
  const filename = path.join(os.tmpdir(), 'escape-comparators-test', 'document.md');
  const processed = await preprocess(markdown, websiteConfig.preprocess, { filename });
  compile(processed.code, { generate: 'server', filename });
  return processed.code;
};

describe('remarkEscapeComparators', () => {
  it('escapes a less-than sign exactly once in prose', async () => {
    const code = await render('a < b, a <= b, x<y, and <3.');
    expect(code).toContain('<p>a &lt; b, a &lt;= b, x&lt;y, and &lt;3.</p>');
    expect(code).not.toContain('&amp;lt;');
  });

  it('leaves inline code spans and code blocks to their own escaping', async () => {
    const code = await render('Use `a<b` here.\n\n```text\nx<y\n```\n');
    expect(code).toContain('<code>a&lt;b</code>');
    expect(code).toContain('x&lt;y');
    expect(code).not.toContain('&amp;lt;');
  });

  it('does not change prose without a less-than sign', async () => {
    expect(await render('plain text')).toContain('<p>plain text</p>');
  });
});
