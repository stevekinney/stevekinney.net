import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compile, preprocess } from 'svelte/compiler';
import websiteConfig from '../../svelte.config';

/** Run Markdown through the website's real preprocessors, exactly as the build does. */
const render = async (markdown: string): Promise<string> => {
  if (!websiteConfig.preprocess) throw new Error('Expected configured preprocessors.');
  const filename = path.join(os.tmpdir(), 'highlighter-test', 'document.md');
  const processed = await preprocess(markdown, websiteConfig.preprocess, { filename });
  // Whatever the highlighter emits must still be valid Svelte.
  compile(processed.code, { generate: 'server', filename });
  return processed.code;
};

const fence = (info: string, body: string): string => `\`\`\`${info}\n${body}\n\`\`\`\n`;

const headerOf = (code: string): string | undefined =>
  /<div class="code-block-header">(.*?)<\/div>/.exec(code)?.[1];

const annotationTexts = (code: string): string[] =>
  [...code.matchAll(/<span class="code-annotation-indicator">Note<\/span> (.*?)<\/span>/g)].map(
    (match) => match[1],
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('code block titles', () => {
  it('reads a double-quoted title', async () => {
    expect(headerOf(await render(fence('ts title="example.ts"', 'const a = 1;')))).toBe(
      'example.ts',
    );
  });

  it('reads a single-quoted title', async () => {
    expect(headerOf(await render(fence("ts title='example.ts'", 'const a = 1;')))).toBe(
      'example.ts',
    );
  });

  it('unescapes quotes and backslashes inside a title', async () => {
    expect(headerOf(await render(fence('ts title="say \\"hi\\" \\\\ bye"', 'const a = 1;')))).toBe(
      'say "hi" \\ bye',
    );
    expect(headerOf(await render(fence("ts title='it\\'s'", 'const a = 1;')))).toBe("it's");
  });

  it('puts the title in a header and moves the scroll region below it', async () => {
    const code = await render(fence('ts title="a.ts"', 'const a = 1;'));
    expect(code).toContain('data-language="ts"');
    expect(code).toMatch(/<div class="code-block-header">a\.ts<\/div><!-- svelte-ignore/);
    expect(code).not.toMatch(/data-language="ts" tabindex/);
  });

  it('renders no header and makes the wrapper itself scrollable without a title', async () => {
    const code = await render(fence('ts', 'const a = 1;'));
    expect(code).not.toContain('code-block-header');
    expect(code).toMatch(/data-language="ts" tabindex="0"/);
  });

  it('keeps a title alongside a highlight range', async () => {
    const code = await render(fence('ts title="a.ts" {1}', 'a\nb'));
    expect(headerOf(code)).toBe('a.ts');
    expect(code.match(/class="line highlighted"/g)).toHaveLength(1);
  });
});

describe('languages', () => {
  it('renders an unknown language as escaped plain text in a plain pre', async () => {
    const code = await render(fence('nonsense', 'a < b && c > d {x}'));
    expect(code).toContain('data-language="nonsense"');
    expect(code).not.toContain('class="shiki');
    expect(code).toContain('<pre style="background:transparent;margin:0;padding:0;color:#d6deeb">');
    expect(code).toContain('a &lt; b &amp;&amp; c &gt; d &#123;x&#125;');
  });

  it('renders the plain-text branch with a title', async () => {
    const code = await render(fence('text title="notes.txt"', 'one\ntwo'));
    expect(headerOf(code)).toBe('notes.txt');
    expect(code).toContain('<code>one\ntwo</code>');
  });

  it('does not treat an inherited property name as a bundled language', async () => {
    const code = await render(fence('constructor', 'a'));
    expect(code).not.toContain('class="shiki');
    expect(code).toContain('data-language="constructor"');
  });

  it('renders a known language through Shiki', async () => {
    const code = await render(fence('ts', 'const a = 1;'));
    expect(code).toContain('class="shiki night-owl"');
    expect(code).not.toMatch(/<pre[^>]*tabindex/);
  });

  it('renders mermaid as an escaped diagram source, not highlighted code', async () => {
    const code = await render(fence('mermaid', 'graph TD\n  a --> b'));
    expect(code).toContain('data-mermaid');
    expect(code).toContain('<pre class="mermaid-source"');
    expect(code).toContain('a --&gt; b');
    expect(code).not.toContain('class="shiki');
  });
});

describe('line highlighting', () => {
  it('marks the lines in a {1-3} range', async () => {
    const code = await render(fence('ts {1-3}', 'a\nb\nc\nd'));
    expect(code.match(/<span class="line highlighted">/g)).toHaveLength(3);
    expect(code.match(/<span class="line">/g)).toHaveLength(1);
  });

  it('ignores a range on a language Shiki does not know', async () => {
    const code = await render(fence('nonsense {1}', 'a\nb'));
    expect(code).not.toContain('highlighted');
  });
});

describe('annotations', () => {
  it('places an annotation after the line above it', async () => {
    const code = await render(fence('ts', 'const a = 1;\n// [!note first]\nconst b = 2;'));
    expect(annotationTexts(code)).toEqual(['first']);
    const annotationAt = code.indexOf('code-annotation"');
    expect(annotationAt).toBeGreaterThan(code.indexOf('a</span>'));
    expect(annotationAt).toBeLessThan(code.indexOf('b</span>'));
  });

  it('keeps an annotation on the last line inside the code element', async () => {
    const code = await render(fence('ts', 'const a = 1;\n// [!note last]'));
    expect(code).toMatch(/<\/span><span class="code-annotation">.*<\/span><\/code><\/pre>/);
  });

  it('places an annotation on the correct line when a {1-3} range is also present', async () => {
    const code = await render(fence('ts {1-3}', 'a\n// [!note about a]\nb\nc\nd'));
    expect(code.match(/class="line highlighted"/g)).toHaveLength(3);
    expect(annotationTexts(code)).toEqual(['about a']);
    const annotationAt = code.indexOf('code-annotation"');
    // The note belongs to the first line, so it sits between the first and second lines.
    expect(annotationAt).toBeGreaterThan(code.indexOf('>a</span>'));
    expect(annotationAt).toBeLessThan(code.indexOf('>b</span>'));
  });

  it('keeps two consecutive annotations on the same line', async () => {
    const code = await render(fence('ts', 'a\n// [!note one]\n// [!note two]\nb'));
    expect(annotationTexts(code)).toEqual(['one', 'two']);
    expect(code.indexOf('code-annotation"')).toBeLessThan(code.indexOf('>b</span>'));
  });

  it('drops an annotation on the first line with a warning that names it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const code = await render(fence('ts', '// [!note orphan]\na\nb'));
    expect(annotationTexts(code)).toEqual([]);
    expect(code).not.toContain('orphan');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('orphan'));
  });

  it('renders annotations in the plain-text branch, after the line they annotate', async () => {
    const code = await render(
      fence('text', 'one\n// [!note about one]\ntwo\n// [!note about two]'),
    );
    expect(annotationTexts(code)).toEqual(['about one', 'about two']);
    expect(code.indexOf('one\n<span class="code-annotation">')).toBeGreaterThan(-1);
    expect(code).toMatch(/two<span class="code-annotation">.*about two.*<\/span><\/code>/);
    expect(code).not.toContain('[!note');
  });

  it('escapes annotation text and keeps inline code', async () => {
    const code = await render(fence('ts', 'a\n// [!note use `<b>` not <i>]'));
    expect(annotationTexts(code)).toEqual(['use <code>&lt;b&gt;</code> not &lt;i&gt;']);
  });
});
