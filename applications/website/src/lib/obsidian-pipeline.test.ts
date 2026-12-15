import { describe, expect, it } from 'vitest';

import { getObsidianDocumentMetadata } from '../../../../packages/markdown/src/obsidian-document';
import { normalizeObsidianMarkdown } from '../../../../packages/markdown/src/obsidian-normalization';
import { frontmatterLength } from '../../../../packages/markdown/src/obsidian-protected-source';
import {
  findPublicationDocument,
  resolveObsidianReference,
} from '../../../../packages/markdown/src/obsidian-resolver';
import {
  applySourceEdits,
  sourceLine,
} from '../../../../packages/markdown/src/obsidian-source-edits';
import { parseObsidianSource } from '../../../../packages/markdown/src/obsidian-syntax';
import type {
  PublicationAttachment,
  PublicationDocument,
  PublicationIndex,
} from '../../../../packages/markdown/src/obsidian-types';

const emptyIndex: PublicationIndex = { documents: [], attachments: [] };

describe('applySourceEdits', () => {
  it('reports overlapping edits with the file and both offset ranges', () => {
    expect(() =>
      applySourceEdits(
        'abcdefghij',
        [
          { start: 2, end: 6, value: 'X' },
          { start: 4, end: 8, value: 'Y' },
        ],
        'writing/example.md',
      ),
    ).toThrow('Overlapping Obsidian source edits in writing/example.md: 2-6 and 4-8.');
  });

  it('reports an insertion inside a replaced span, and accepts touching edits', () => {
    expect(() =>
      applySourceEdits('abcdef', [
        { start: 1, end: 5, value: '' },
        { start: 3, end: 3, value: 'Z' },
      ]),
    ).toThrow('Overlapping');
    expect(
      applySourceEdits('abcdef', [
        { start: 1, end: 3, value: '' },
        { start: 3, end: 3, value: 'Z' },
        { start: 3, end: 4, value: '' },
      ]).markdown,
    ).toBe('aZef');
  });

  it('names the file for out-of-range offsets', () => {
    expect(() => applySourceEdits('abc', [{ start: 1, end: 9, value: '' }], 'a.md')).toThrow(
      'Invalid Obsidian source edit offsets in a.md: 1-9 of 3.',
    );
  });
});

describe('sourceLine', () => {
  it('counts the newlines before an offset', () => {
    const source = 'one\ntwo\n\nfour';
    expect(sourceLine(source, 0)).toBe(1);
    expect(sourceLine(source, 3)).toBe(1);
    expect(sourceLine(source, 4)).toBe(2);
    expect(sourceLine(source, 8)).toBe(3);
    expect(sourceLine(source, source.length)).toBe(4);
  });
});

describe('footnote lowering', () => {
  const normalize = (source: string) =>
    normalizeObsidianMarkdown(source, {
      sourcePath: 'writing/note.md',
      publicationIndex: emptyIndex,
    });

  it('reports a reference inside an unreferenced definition with its file and offset', () => {
    const source = 'Intro line\n\n[^1]: nested[^2]\n\n[^2]: body\n';
    const result = normalize(source);
    expect(result.diagnostics).toHaveLength(1);
    const offset = source.indexOf('[^2]');
    expect(result.diagnostics[0]).toMatchObject({ file: 'writing/note.md', line: 3 });
    expect(result.diagnostics[0].message).toContain('footnotes consistently');
    expect(result.diagnostics[0].message).toContain(`offset ${offset}`);
    expect(result.markdown).toBe(source);
  });

  it('still lowers a reference nested inside a referenced definition', () => {
    const result = normalize('Text[^1]\n\n[^1]: one[^2]\n\n[^2]: two\n');
    expect(result.diagnostics).toEqual([]);
    expect(result.markdown.match(/data-obsidian-footnote=/g)).toHaveLength(2);
    expect(result.markdown).not.toContain('[^');
  });
});

describe('frontmatterLength', () => {
  it.each([
    ['', 0],
    ['---', 0],
    ['---\n', 0],
    ['---\ntitle: x\n', 0],
    ['---\ntitle: x\n---', 16],
    ['---\ntitle: x\n---\nbody', 17],
    ['---\r\ntitle: x\r\n---\r\nbody', 20],
    ['﻿---\ntitle: x\n---\nbody', 18],
    ['text\n---\ntitle: x\n---\n', 0],
  ])('finds the fenced block in %j', (source, expected) => {
    expect(frontmatterLength(source)).toBe(expected);
  });

  it('is the body start the document metadata reports', () => {
    for (const source of ['---\r\na: 1\r\n---\r\n# H\r\n', '---\na: 1\n---', '---\n# H\n']) {
      const metadata = getObsidianDocumentMetadata({
        sourcePath: 'writing/f.md',
        route: '/f',
        source,
      });
      expect(metadata.bodyStart).toBe(frontmatterLength(source));
    }
  });

  it('keeps wiki-link syntax inside frontmatter out of the parsed nodes', () => {
    const source = '---\r\nrelated: "[[Other]] %% c %%"\r\n---\r\nBody [[Real]]\r\n';
    expect(
      parseObsidianSource(source).nodes.map((node) =>
        source.slice(node.position.start, node.position.end),
      ),
    ).toEqual(['[[Real]]']);
  });
});

describe('block identifiers', () => {
  it('accept letters, digits and dashes, matching the tokenizer', () => {
    const types = (source: string) => parseObsidianSource(source).nodes.map((node) => node.type);
    expect(types('Paragraph ^ab-12\n')).toEqual(['blockDefinition']);
    expect(types('Paragraph ^ab_12\n')).toEqual([]);
  });
});

describe('indexed reference lookups', () => {
  const documentAt = (sourcePath: string, aliases?: readonly string[]): PublicationDocument => ({
    sourcePath,
    route: `/${sourcePath}`,
    source: '',
    aliases,
  });
  const attachmentAt = (sourcePath: string): PublicationAttachment => ({
    sourcePath,
    url: `/${sourcePath}`,
    mimeType: 'image/png',
  });
  const resolve = (
    target: string,
    index: PublicationIndex,
    kind: 'document' | 'attachment' = 'document',
    sourcePath = 'writing/host.md',
  ) => resolveObsidianReference(target, { sourcePath, publicationIndex: index }, kind);

  it('finds a document by alias with or without the Markdown suffix', () => {
    const index = { documents: [documentAt('writing/a.md', ['Nickname'])], attachments: [] };
    expect(resolve('Nickname', index).reference).toMatchObject({ kind: 'document' });
    expect(resolve('Nickname.md', index).reference).toMatchObject({ kind: 'document' });
  });

  it('reports a document published twice as ambiguous', () => {
    const index = {
      documents: [documentAt('writing/a.md'), documentAt('writing/a.md')],
      attachments: [],
    };
    expect(resolve('writing/a', index).diagnostics[0]?.message).toContain('Ambiguous');
    expect(findPublicationDocument(index, 'writing/a.md')).toBe(index.documents[0]);
    expect(findPublicationDocument(index, 'writing/missing.md')).toBeUndefined();
  });

  it('prefers a source-relative match over a root-qualified one and keeps index order', () => {
    const relative = documentAt('writing/sub/n.md');
    const rooted = documentAt('sub/n.md');
    expect(
      resolve('sub/n', { documents: [rooted, relative], attachments: [] }).reference,
    ).toMatchObject({ document: relative });
  });

  it('matches attachments by exact path, any /static/ suffix, backslashes, and basename', () => {
    const exact = attachmentAt('writing/img/a.png');
    const nested = attachmentAt('apps/static/static/b.png');
    const windows = attachmentAt('writing\\img\\c.png');
    const index = { documents: [], attachments: [exact, nested, windows] };
    const url = (target: string) => {
      const reference = resolve(target, index, 'attachment').reference;
      return reference?.kind === 'attachment' ? reference.attachment : undefined;
    };
    expect(url('img/a.png')).toBe(exact);
    expect(url('static/b.png')).toBe(nested);
    expect(url('b.png')).toBe(nested);
    expect(url('/b.png')).toBe(nested);
    expect(url('img/c.png')).toBe(windows);
    expect(url('a.png')).toBe(exact);
    expect(url('nope.png')).toBeUndefined();
  });

  it('reports an attachment basename shared by two files as ambiguous', () => {
    const index = {
      documents: [],
      attachments: [attachmentAt('writing/one/x.png'), attachmentAt('writing/two/x.png')],
    };
    expect(resolve('x.png', index, 'attachment').diagnostics[0]?.message).toContain('Ambiguous');
  });
});
