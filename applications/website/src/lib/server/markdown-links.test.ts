import { describe, expect, it } from 'vitest';

import { absolutizeMarkdownLinks } from './markdown-links';

const origin = 'https://stevekinney.com';
const fix = (markdown: string, sourcePath = 'writing/post.md') =>
  absolutizeMarkdownLinks(markdown, sourcePath);

describe('absolutizeMarkdownLinks', () => {
  it('resolves ./x.md in a post to the post route', () => {
    expect(fix('See [next](./next.md).').markdown).toBe(`See [next](${origin}/writing/next).`);
  });

  it('resolves ../x.md and sibling lessons in a course', () => {
    expect(fix('[a](../other/page.md)', 'courses/testing/the-basics.md').markdown).toBe(
      `[a](${origin}/courses/other/page)`,
    );
    expect(fix('[a](./exercises.md)', 'courses/testing/the-basics.md').markdown).toBe(
      `[a](${origin}/courses/testing/exercises)`,
    );
    expect(fix('[a](./exercises.md)', 'courses/testing/README.md').markdown).toBe(
      `[a](${origin}/courses/testing/exercises)`,
    );
  });

  it('resolves a link to a course README to the course route without a trailing slash', () => {
    expect(fix('[c](./README.md)', 'courses/testing/the-basics.md').markdown).toBe(
      `[c](${origin}/courses/testing)`,
    );
  });

  it('keeps fragments and queries when it resolves', () => {
    expect(fix('[a](./next.md#part)').markdown).toBe(`[a](${origin}/writing/next#part)`);
    expect(fix('[a](/writing/next/?a=1#part)').markdown).toBe(
      `[a](${origin}/writing/next?a=1#part)`,
    );
  });

  it('gives root-relative links the origin, in both written forms', () => {
    expect(fix('[a](/writing/x) and [b](</courses/y/z>)').markdown).toBe(
      `[a](${origin}/writing/x) and [b](<${origin}/courses/y/z>)`,
    );
    expect(fix('[a](/)').markdown).toBe(`[a](${origin}/)`);
  });

  it('keeps angle brackets and titles', () => {
    expect(fix('[a](</courses/y/a (b)> "Title")').markdown).toBe(
      `[a](<${origin}/courses/y/a (b)> "Title")`,
    );
  });

  it('rewrites reference definitions and images', () => {
    expect(fix('[a][1]\n\n[1]: ./next.md "T"').markdown).toBe(
      `[a][1]\n\n[1]: ${origin}/writing/next "T"`,
    );
    expect(fix('![alt](/images/x.png)').markdown).toBe(`![alt](${origin}/images/x.png)`);
  });

  it('rewrites root-relative attributes in raw HTML', () => {
    expect(fix('<a href="/writing/x">x</a>').markdown).toBe(`<a href="${origin}/writing/x">x</a>`);
  });

  it('leaves anchors, absolute URLs and mailto alone', () => {
    const source = '[a](#top) [b](https://example.com/x?a=1) [c](mailto:a@b.co) [d](http://e.com)';
    expect(fix(source)).toEqual({ markdown: source, unresolved: [] });
  });

  it('upgrades protocol-relative targets', () => {
    expect(fix('[a](//example.com/x)').markdown).toBe('[a](https://example.com/x)');
  });

  it('never touches fenced code, indented code or inline code', () => {
    const source = [
      '```md',
      '[a](./next.md)',
      '```',
      '',
      '    [b](./next.md)',
      '',
      'Use `[c](./next.md)` here.',
    ].join('\n');
    expect(fix(source)).toEqual({ markdown: source, unresolved: [] });
  });

  it('changes nothing but link targets', () => {
    const source =
      '# T\n\n*em* and **bold** [x](./y.md "t") <br>\n\n| a | b |\n| - | - |\n| [z](/q) | 1 |\n';
    expect(fix(source).markdown).toBe(
      source.replace('./y.md', `${origin}/writing/y`).replace('/q)', `${origin}/q)`),
    );
  });

  it('reports a relative target it cannot resolve and leaves it as written', () => {
    expect(fix('[a](notes/readme)')).toEqual({
      markdown: '[a](notes/readme)',
      unresolved: ['notes/readme'],
    });
  });
});
