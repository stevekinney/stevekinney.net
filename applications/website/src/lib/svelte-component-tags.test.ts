import { describe, expect, it } from 'vitest';
import {
  findSvelteComponentRegions,
  mapOutsideProtectedMarkup,
  maskProtectedMarkup,
  maskSvelteComponentTags,
} from '../../../../packages/markdown/src/svelte-component-tags';

const regionTexts = (source: string): string[] =>
  findSvelteComponentRegions(source).map(({ start, end }) => source.slice(start, end));

describe('maskSvelteComponentTags', () => {
  it('blanks an opening tag and preserves every offset', () => {
    const source = 'before <Example value="x" /> after';
    const masked = maskSvelteComponentTags(source);
    expect(masked).toHaveLength(source.length);
    expect(masked).toBe(`before ${' '.repeat('<Example value="x" />'.length)} after`);
  });

  it('keeps going past a > inside a quoted attribute', () => {
    const source = '<Example label="a > b" other=\'c < d\'>text</Example>';
    expect(maskSvelteComponentTags(source)).toBe(
      `${' '.repeat('<Example label="a > b" other=\'c < d\'>'.length)}text</Example>`,
    );
  });

  it('keeps going past > and < inside a {} expression', () => {
    const source = '<Example value={a > b && c < d}>text</Example>';
    expect(maskSvelteComponentTags(source)).toBe(
      `${' '.repeat('<Example value={a > b && c < d}>'.length)}text</Example>`,
    );
  });

  it('keeps going past a } inside a string inside an expression', () => {
    const source = '<Example value={"}"} />rest';
    expect(maskSvelteComponentTags(source)).toBe(
      `${' '.repeat('<Example value={"}"} />'.length)}rest`,
    );
  });

  it('keeps going past a > inside a template literal inside an expression', () => {
    const source = '<Example value={`a > ${b}`}>x';
    expect(maskSvelteComponentTags(source)).toBe(
      `${' '.repeat('<Example value={`a > ${b}`}>'.length)}x`,
    );
  });

  it('honours an escaped quote inside a string', () => {
    const source = '<Example label="say \\" > hi">x';
    expect(maskSvelteComponentTags(source)).toBe(
      `${' '.repeat('<Example label="say \\" > hi">'.length)}x`,
    );
  });

  it('keeps going past a quote or > inside a JavaScript comment in an expression', () => {
    const block = "<Example value={a /* it's > */ + b}>x";
    expect(maskSvelteComponentTags(block)).toBe(`${' '.repeat(block.length - 1)}x`);
    const line = "<Example value={a // don't >\n}>x";
    expect(maskSvelteComponentTags(line)).toBe(`${' '.repeat(line.length - 1)}x`);
  });

  it('keeps going past a backtick inside a template literal substitution', () => {
    const nested = '<Example value={`a ${"`"} > b`}>x';
    expect(maskSvelteComponentTags(nested)).toBe(`${' '.repeat(nested.length - 1)}x`);
    const braces = '<Example value={`${{ a: "}" }.a} >`}>x';
    expect(maskSvelteComponentTags(braces)).toBe(`${' '.repeat(braces.length - 1)}x`);
  });

  it('does not treat // inside a regular expression literal as a comment', () => {
    const escaped = '<Example value={/\\/\\//.test(url)} />x';
    expect(maskSvelteComponentTags(escaped)).toBe(`${' '.repeat(escaped.length - 1)}x`);
    const inClass = '<Example value={/[/]>/.test(url)} />x';
    expect(maskSvelteComponentTags(inClass)).toBe(`${' '.repeat(inClass.length - 1)}x`);
    const afterKeyword = '<Example value={() => { return /\\/\\//; }} />x';
    expect(maskSvelteComponentTags(afterKeyword)).toBe(`${' '.repeat(afterKeyword.length - 1)}x`);
  });

  it('still reads a slash after a value as division', () => {
    const source = "<Example value={a / b / 'x>'} />x";
    expect(maskSvelteComponentTags(source)).toBe(`${' '.repeat(source.length - 1)}x`);
    for (const postfix of ['<Example value={count++ / total} />x', '<Example value={n-- / 2} />x'])
      expect(maskSvelteComponentTags(postfix)).toBe(`${' '.repeat(postfix.length - 1)}x`);
  });

  it('does not treat // in an unquoted attribute value as a comment', () => {
    const source = '<Example href=http://example.com>x';
    expect(maskSvelteComponentTags(source)).toBe(`${' '.repeat(source.length - 1)}x`);
  });

  it('ignores lower-case HTML elements and a bare less-than sign', () => {
    const source = '<div>a < b</div> <p>text</p>';
    expect(maskSvelteComponentTags(source)).toBe(source);
  });

  it('recognises member-expression component names', () => {
    expect(maskSvelteComponentTags('<Tabs.Item>x')).toBe(`${' '.repeat('<Tabs.Item>'.length)}x`);
  });

  it('leaves an unterminated opening tag untouched', () => {
    const source = 'text <Example value="x" and more text';
    expect(maskSvelteComponentTags(source)).toBe(source);
  });

  it('leaves an opening tag whose quote never closes untouched', () => {
    const source = 'text <Example value="x>more';
    expect(maskSvelteComponentTags(source)).toBe(source);
  });
});

describe('findSvelteComponentRegions', () => {
  it('returns a self-closing tag as its own region', () => {
    expect(regionTexts('a <Example value="1" /> b')).toEqual(['<Example value="1" />']);
  });

  it('spans from the opening tag through its closing tag', () => {
    expect(regionTexts('a <Example>inner **text**</Example> b')).toEqual([
      '<Example>inner **text**</Example>',
    ]);
  });

  it('matches nested tags of the same name to the outermost closing tag', () => {
    const source = 'x <Box>a <Box>b</Box> c</Box> y';
    expect(regionTexts(source)).toEqual(['<Box>a <Box>b</Box> c</Box>']);
  });

  it('does not count a nested self-closing tag of the same name as a level', () => {
    const source = '<Box>a <Box /> b</Box> tail';
    expect(regionTexts(source)).toEqual(['<Box>a <Box /> b</Box>']);
  });

  it('does not end a region at a closing tag inside a JavaScript comment in an expression', () => {
    const source = "<Example>{a /* it's </Example> */}</Example>";
    expect(regionTexts(source)).toEqual([source]);
  });

  it('keeps sibling regions separate', () => {
    expect(regionTexts('<A>1</A> and <B>2</B>')).toEqual(['<A>1</A>', '<B>2</B>']);
  });

  it('does not end a region at a closing tag that sits inside a {} expression', () => {
    const source = '<Box>{"</Box>"}tail</Box> after';
    expect(regionTexts(source)).toEqual(['<Box>{"</Box>"}tail</Box>']);
  });

  it('does not end a region at a closing tag inside an HTML comment', () => {
    const source = '<Box>a <!-- </Box> --> b</Box> after';
    expect(regionTexts(source)).toEqual(['<Box>a <!-- </Box> --> b</Box>']);
  });

  it('does not end a region at a closing tag inside a quoted attribute of an inner element', () => {
    const source = '<Box><span title="</Box>">x</span></Box> after';
    expect(regionTexts(source)).toEqual(['<Box><span title="</Box>">x</span></Box>']);
  });

  it('yields no region for an opening tag that is never closed', () => {
    expect(regionTexts('<Box>never closed')).toEqual([]);
  });

  it('yields no region when an HTML comment is never closed before the closing tag', () => {
    expect(regionTexts('<Box>a <!-- oops </Box>')).toEqual([]);
  });

  it('yields no region for an unterminated opening tag', () => {
    expect(regionTexts('<Box value="x"')).toEqual([]);
  });
});

describe('maskProtectedMarkup', () => {
  it('blanks HTML comments and component opening tags but not the text between them', () => {
    const source = 'a <!-- hidden --> b <Example x="1">c</Example>';
    const masked = maskProtectedMarkup(source);
    expect(masked).toHaveLength(source.length);
    expect(masked).toBe(
      `a ${' '.repeat('<!-- hidden -->'.length)} b ${' '.repeat('<Example x="1">'.length)}c</Example>`,
    );
  });

  it('blanks an unterminated HTML comment through the end of the source', () => {
    expect(maskProtectedMarkup('a <!-- never closed')).toBe(
      `a ${' '.repeat('<!-- never closed'.length)}`,
    );
  });
});

describe('mapOutsideProtectedMarkup', () => {
  const upper = (segment: string): string => segment.toUpperCase();

  it('transforms everything outside comments and opening tags, closing tags included', () => {
    expect(mapOutsideProtectedMarkup('a <!-- b --> c <Example d="e">f</Example> g', upper)).toBe(
      'A <!-- b --> C <Example d="e">F</EXAMPLE> G',
    );
  });

  it('leaves a quoted > inside an opening tag untransformed', () => {
    expect(mapOutsideProtectedMarkup('a <Example label="x > y">b', upper)).toBe(
      'A <Example label="x > y">B',
    );
  });

  it('transforms everything when nothing is protected', () => {
    expect(mapOutsideProtectedMarkup('plain < text', upper)).toBe('PLAIN < TEXT');
  });
});
