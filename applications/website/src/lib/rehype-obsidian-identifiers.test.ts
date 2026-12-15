import { Buffer } from 'node:buffer';

import type { Element, Root } from 'hast';
import { describe, expect, it } from 'vitest';
import { VFile } from 'vfile';

import rehypeObsidianIdentifiers from '@stevekinney/markdown/rehype-obsidian-identifiers';

const run = (tree: Root): void => {
  const transformer = (
    rehypeObsidianIdentifiers as unknown as () => (tree: Root, file: VFile) => void
  )();
  transformer(tree, new VFile({ path: '/repository/writing/note.md' }));
};

const footnoteMarker = (html: string): { type: 'raw'; value: string }[] => [
  {
    type: 'raw',
    value: `<span data-obsidian-footnote="${Buffer.from(html).toString('base64url')}">`,
  },
  { type: 'raw', value: '</span>' },
];

describe('rehypeObsidianIdentifiers', () => {
  it('visits the node after a marker that restores to nothing', () => {
    // A document type declaration parses to a node that is filtered out, so the marker vanishes.
    const tree = {
      type: 'root',
      children: [
        ...footnoteMarker('<!doctype html>'),
        ...footnoteMarker('<em>kept</em>'),
        {
          type: 'raw',
          value: `<span data-obsidian-footnote="${Buffer.from('<b>x</b>').toString('base64url')}"></span>`,
        },
      ],
    } as Root;
    run(tree);
    expect(tree.children.map((child) => child.type)).toEqual(['element', 'element']);
    expect((tree.children[0] as Element).tagName).toBe('em');
  });

  it('restores a heading identifier from either marker shape, decoding escaped characters', () => {
    const heading = (children: Element['children']): Root =>
      ({
        type: 'root',
        children: [{ type: 'element', tagName: 'h2', properties: {}, children }],
      }) as Root;
    const whole = heading([
      {
        type: 'raw',
        value: '<span data-obsidian-heading="a-&amp;-&lt;b&gt;-&quot;-&#123;-&#96;"></span>',
      },
      { type: 'text', value: 'Title' },
    ]);
    const split = heading([
      { type: 'raw', value: '<span data-obsidian-heading="plain">' },
      { type: 'raw', value: '</span>' },
      { type: 'text', value: 'Title' },
    ]);
    run(whole);
    run(split);
    expect((whole.children[0] as Element).properties.id).toBe('a-&-<b>-"-{-`');
    expect((split.children[0] as Element).properties.id).toBe('plain');
    expect((whole.children[0] as Element).children).toHaveLength(1);
    expect((split.children[0] as Element).children).toHaveLength(1);
  });

  it('rejects a footnote marker whose payload does not round-trip', () => {
    const tree = {
      type: 'root',
      children: [
        { type: 'raw', value: '<span data-obsidian-footnote="AB">' },
        { type: 'raw', value: '</span>' },
      ],
    } as Root;
    expect(() => run(tree)).toThrow('Invalid Obsidian footnote encoding.');
  });
});
