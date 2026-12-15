import { Buffer } from 'node:buffer';
import type { Element } from 'hast';
import { toHtml } from 'hast-util-to-html';
import type { Root } from 'mdast';
import { toHast } from 'mdast-util-to-hast';
import { visit } from 'unist-util-visit';
import { normalizeObsidianReferences } from './obsidian-embeds.ts';
import { resolveObsidianReference } from './obsidian-resolver.ts';
import { applySourceEdits, sourceLine, type SourceEdit } from './obsidian-source-edits.ts';
import { parseGfmMarkdown, parseObsidianSource } from './obsidian-syntax.ts';
import type { NormalizationContext, NormalizedMarkdown, SourceMapping } from './obsidian-types.ts';

const obsidianTextSyntax =
  /\[\[|%%|==(?=\S)[^\r\n]*?\S==|\$\$[\s\S]*?\$\$|(?<!\$)\$[^$\r\n]+?\$(?!\$)|\^[A-Za-z0-9-]+\s*(?=\r?\n|$)/;

type TreeInspection = {
  /** The tree holds syntax that only Obsidian normalization can lower. */
  requiresNormalization: boolean;
  /** A link points at a publication document, so the reference pass has work to do. */
  requiresReferences: boolean;
};

/** Walk one Markdown tree once and report both whether and how it needs normalization. */
const inspectTree = (tree: Root, context: NormalizationContext): TreeInspection => {
  let requiresNormalization = false;
  let requiresReferences = false;
  const resolvesToDocument = new Map<string, boolean>();
  const isDocument = (path: string): boolean => {
    let result = resolvesToDocument.get(path);
    if (result === undefined) {
      result = resolveObsidianReference(path, context).reference?.kind === 'document';
      resolvesToDocument.set(path, result);
    }
    return result;
  };
  visit(tree, (node) => {
    if (node.type === 'text' && obsidianTextSyntax.test(node.value)) requiresNormalization = true;
    if (node.type === 'footnoteReference' || node.type === 'footnoteDefinition')
      requiresNormalization = true;
    if (!('url' in node) || typeof node.url !== 'string') return;
    const path = node.url.split(/[?#]/u, 1)[0];
    const linksToDocument = /\.md$/i.test(path) || isDocument(path);
    if (linksToDocument) requiresReferences = true;
    // Existing URL rewriting handles ordinary Markdown documents. Resolve only
    // cross-document fragments and queries, which need the publication index.
    if (/\.md(?:[?#])/i.test(node.url)) requiresNormalization = true;
    // Extensionless links to publication documents need the same fragment and route handling.
    else if (
      /[?#]/u.test(node.url) &&
      !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/iu.test(node.url) &&
      isDocument(path)
    )
      requiresNormalization = true;
  });
  return { requiresNormalization, requiresReferences };
};

const unchanged = (source: string): Pick<NormalizedMarkdown, 'markdown' | 'sourceMap'> => ({
  markdown: source,
  sourceMap: [
    {
      generatedStart: 0,
      generatedEnd: source.length,
      sourceStart: 0,
      sourceEnd: source.length,
    },
  ],
});

/**
 * Mappings are contiguous and ordered, so the one covering `offset` is the first whose generated
 * end passes it; an `end` lookup also accepts the boundary itself.
 */
const originalOffset = (
  mappings: readonly SourceMapping[],
  offset: number,
  end = false,
): number => {
  let low = 0;
  let high = mappings.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    const generatedEnd = mappings[middle].generatedEnd;
    if (end ? generatedEnd >= offset : generatedEnd > offset) high = middle;
    else low = middle + 1;
  }
  const mapping = mappings[low];
  if (!mapping || offset < mapping.generatedStart) return offset;
  return mapping.generatedEnd - mapping.generatedStart === mapping.sourceEnd - mapping.sourceStart
    ? mapping.sourceStart + offset - mapping.generatedStart
    : end
      ? mapping.sourceEnd
      : mapping.sourceStart;
};

type FootnoteLowering = Pick<NormalizedMarkdown, 'markdown' | 'sourceMap'> & {
  /** Offset of the first reference that GFM could not pair with a rendered footnote. */
  failedAt?: number;
};

/** Carry modern GFM footnotes past mdsvex's older Markdown parser. */
const lowerObsidianFootnotes = (source: string, file: string): FootnoteLowering => {
  if (!source.includes('[^')) return applySourceEdits(source, [], file);
  const tree = parseGfmMarkdown(source);
  const references: Array<{ start: number; end: number }> = [];
  const definitions: Array<{ start: number; end: number }> = [];
  visit(tree, (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    if (node.type === 'footnoteReference') references.push({ start, end });
    if (node.type === 'footnoteDefinition') definitions.push({ start, end });
  });
  // Deleting an outer definition already removes anything nested inside it.
  const outermost = definitions.filter(
    (definition) =>
      !definitions.some(
        (other) =>
          other !== definition &&
          other.start <= definition.start &&
          definition.end <= other.end &&
          (other.start < definition.start || other.end > definition.end),
      ),
  );
  const edits: SourceEdit[] = outermost.map((definition) => ({ ...definition, value: '' }));
  if (!references.length) return applySourceEdits(source, edits, file);
  const html = toHast(tree, { allowDangerousHtml: true });
  const links = new Map<number, Element>();
  let section: Element | undefined;
  visit(html, 'element', (node) => {
    if (
      node.tagName === 'sup' &&
      node.position?.start.offset !== undefined &&
      node.children.some((child) => child.type === 'element' && child.properties.dataFootnoteRef)
    )
      links.set(node.position.start.offset, node);
    if (node.tagName === 'section' && node.properties.dataFootnotes) section = node;
  });
  if (!section || links.size !== references.length)
    return {
      ...applySourceEdits(source, [], file),
      failedAt: (references.find((reference) => !links.has(reference.start)) ?? references[0])
        .start,
    };
  const transport = (node: Element, inline: boolean): string => {
    const escaped = toHtml(node, { allowDangerousHtml: true })
      .replaceAll('{', '&#123;')
      .replaceAll('}', '&#125;')
      .replaceAll('`', '&#96;');
    const encoded = Buffer.from(escaped).toString('base64url');
    const tag = inline ? 'span' : 'div';
    return `<${tag} data-obsidian-footnote="${encoded}"></${tag}>`;
  };
  for (const reference of references) {
    // A reference inside a definition leaves with that definition; its link is in the section.
    if (outermost.some((d) => d.start <= reference.start && reference.end <= d.end)) continue;
    edits.push({ ...reference, value: transport(links.get(reference.start)!, true) });
  }
  edits.push({
    start: source.length,
    end: source.length,
    value: `\n\n${transport(section, false)}\n`,
  });
  return applySourceEdits(source, edits, file);
};

/** Normalize the exact same content for collection, rendering, and text publication. */
export const normalizeObsidianMarkdown = (
  source: string,
  context: NormalizationContext,
): NormalizedMarkdown => {
  const inspection = context.markdownTree && inspectTree(context.markdownTree, context);
  if (
    inspection &&
    Buffer.byteLength(source) <= 10 * 1024 * 1024 &&
    !inspection.requiresNormalization
  )
    return {
      ...unchanged(source),
      dependencies: [],
      diagnostics: [],
    };
  const parsed = parseObsidianSource(source);
  const requiresReferences =
    parsed.nodes.some((node) =>
      ['blockDefinition', 'comment', 'embed', 'wikiLink'].includes(node.type),
    ) || (inspection ?? inspectTree(parsed.tree, context)).requiresReferences;
  const references = requiresReferences
    ? normalizeObsidianReferences(source, context)
    : { ...unchanged(source), dependencies: [], diagnostics: [] };
  // Failed expansion is never publishable. Avoid parsing its potentially large
  // intermediate body again once the inclusion budget has already been exceeded.
  if (references.diagnostics.some((issue) => issue.message.includes('exceeds 10 MiB')))
    return references;
  const edits: SourceEdit[] = [];
  const diagnostics = [...references.diagnostics];
  for (const node of parseObsidianSource(references.markdown).nodes) {
    const { start, end } = node.position;
    const raw = references.markdown.slice(start, end);
    if (node.type === 'comment') {
      edits.push({ start, end, value: '' });
      if (raw.length < 4 || !raw.endsWith('%%'))
        diagnostics.push({
          file: context.sourcePath,
          line: sourceLine(source, originalOffset(references.sourceMap, start)),
          message: 'Unclosed Obsidian comment.',
        });
    } else if (node.type === 'highlight') {
      edits.push(
        { start, end: start + 2, value: '<mark>' },
        { start: end - 2, end, value: '</mark>' },
      );
    } else if (node.type === 'inlineMath' || node.type === 'math') {
      const display = node.type === 'math' ? 'block' : 'inline';
      const tag = display === 'block' ? 'div' : 'span';
      edits.push({
        start,
        end,
        value: `<${tag} data-obsidian-math="${Buffer.from(node.value).toString('base64url')}" data-display="${display}"></${tag}>`,
      });
    }
  }
  const syntax = applySourceEdits(references.markdown, edits, context.sourcePath);
  const { failedAt, ...footnotes } = lowerObsidianFootnotes(syntax.markdown, context.sourcePath);
  if (failedAt !== undefined) {
    const offset = originalOffset(references.sourceMap, originalOffset(syntax.sourceMap, failedAt));
    diagnostics.push({
      file: context.sourcePath,
      line: sourceLine(source, offset),
      message: `Could not render Obsidian footnotes consistently: the reference at offset ${offset} has no matching rendered footnote.`,
    });
  }
  const lowered = {
    ...footnotes,
    sourceMap: footnotes.sourceMap.map((mapping) => ({
      ...mapping,
      sourceStart: originalOffset(syntax.sourceMap, mapping.sourceStart),
      sourceEnd: originalOffset(syntax.sourceMap, mapping.sourceEnd, true),
    })),
  };
  if (Buffer.byteLength(lowered.markdown) > 10 * 1024 * 1024)
    diagnostics.push({
      file: context.sourcePath,
      line: 1,
      message: 'Obsidian expanded output exceeds 10 MiB.',
    });
  return {
    ...lowered,
    dependencies: references.dependencies,
    diagnostics,
    sourceMap: lowered.sourceMap.map((mapping) => ({
      ...mapping,
      sourceStart: originalOffset(references.sourceMap, mapping.sourceStart),
      sourceEnd: originalOffset(references.sourceMap, mapping.sourceEnd, true),
    })),
  };
};
