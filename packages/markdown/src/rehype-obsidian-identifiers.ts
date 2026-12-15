import type { Element, Root } from 'hast';
import type { Raw } from 'mdast-util-to-hast';
import type { Plugin } from 'unified';
import { visit } from 'unist-util-visit';
import { fromHtml } from 'hast-util-from-html';

import { decodeMarker } from './rehype-obsidian-markers.ts';
import { sourceFileName } from './source-file-name.ts';
import { findSvelteComponentRegions, maskSvelteComponentTags } from './svelte-component-tags.ts';

/** Parse restored HTML while keeping mdsvex component regions as raw nodes. */
const fromHtmlPreservingSvelteComponents = (value: string): Root => {
  const components = new Map<string, string>();
  let componentIndex = 0;
  // Placeholders must not collide with text the author already wrote.
  let placeholder = 'svelte-component';
  while (value.includes(placeholder)) placeholder += 'x';
  const placeholderPattern = new RegExp(`${placeholder}-\\d+`, 'g');
  const protect = (component: string): string => {
    const token = `${placeholder}-${componentIndex++}`;
    components.set(
      token,
      component.replaceAll('&#123;', '{').replaceAll('&#125;', '}').replaceAll('&#96;', '`'),
    );
    return token;
  };
  // The footnote transport encodes braces, so scan the decoded markup and re-encode what stays HTML.
  const decoded = value
    .replaceAll('&#123;', '{')
    .replaceAll('&#125;', '}')
    .replaceAll('&#96;', '`');
  const encode = (text: string): string =>
    text.replaceAll('{', '&#123;').replaceAll('}', '&#125;').replaceAll('`', '&#96;');
  let protectedValue = '';
  let cursor = 0;
  for (const region of findSvelteComponentRegions(decoded)) {
    protectedValue +=
      encode(decoded.slice(cursor, region.start)) +
      protect(decoded.slice(region.start, region.end));
    cursor = region.end;
  }
  protectedValue += encode(decoded.slice(cursor));
  const parsed = fromHtml(protectedValue, { fragment: true });
  if (!components.size) return parsed;
  visit(parsed, 'text', (node, index, parent) => {
    if (index === undefined || !parent) return;
    const children: Array<{ type: 'text'; value: string } | { type: 'raw'; value: string }> = [];
    let offset = 0;
    for (const match of node.value.matchAll(placeholderPattern)) {
      const token = match[0];
      const component = components.get(token);
      if (!component || match.index === undefined) continue;
      if (match.index > offset)
        children.push({ type: 'text', value: node.value.slice(offset, match.index) });
      children.push({ type: 'raw', value: component });
      offset = match.index + token.length;
    }
    if (!children.length) return;
    if (offset < node.value.length)
      children.push({ type: 'text', value: node.value.slice(offset) });
    parent.children.splice(index, 1, ...children);
  });
  return parsed;
};

const headingMarkerPattern = /^<span data-obsidian-heading="([^"]+)"><\/span>$/;
const headingOpeningPattern = /^<span data-obsidian-heading="([^"]+)">$/;

/** The normalizer writes the identifier through `escapeObsidianHtml`; undo exactly that. */
const decodeHeadingIdentifier = (value: string): string =>
  value.replace(/&(amp|lt|gt|quot|#123|#125|#96);/g, (_, name: string) => HEADING_ENTITIES[name]);
const HEADING_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#123': '{',
  '#125': '}',
  '#96': '`',
};

/** Restore explicit embed heading IDs before rehype-slug assigns ordinary heading IDs. */
const rehypeObsidianIdentifiers: Plugin<[], Root> = () => (tree) => {
  visit(tree, 'raw', (node, index, parent) => {
    if (index === undefined || !parent) return;
    const match =
      /^<(span|div) data-obsidian-footnote="([A-Za-z0-9_-]+)">(<\/(?:span|div)>)?$/.exec(
        node.value,
      );
    if (!match) return;
    const closing = `</${match[1]}>`;
    const next = parent.children[index + 1];
    if (match[3] ? match[3] !== closing : next?.type !== 'raw' || next.value !== closing)
      throw new Error('Invalid Obsidian footnote marker.');
    const parsed = fromHtmlPreservingSvelteComponents(decodeMarker(match[2], 'footnote encoding'));
    const replacements = parsed.children.filter((child) => child.type !== 'doctype');
    parent.children.splice(index, match[3] ? 1 : 2, ...replacements);
    // Resume after what was inserted: the replacement can be shorter or longer than the marker.
    return index + replacements.length;
  });
  visit(tree, 'raw', (node, index, parent) => {
    if (
      index === undefined ||
      !parent ||
      !node.value.startsWith('<img data-obsidian-attachment="" ')
    )
      return;
    const parsed = fromHtml(node.value, { fragment: true });
    const element = parsed.children[0];
    if (parsed.children.length === 1 && element?.type === 'element' && element.tagName === 'img') {
      delete element.properties.dataObsidianAttachment;
      parent.children.splice(index, 1, element);
    }
  });
  visit(tree, 'element', (node: Element) => {
    if (!/^h[1-6]$/.test(node.tagName)) return;
    node.children = node.children.filter((child) => {
      if (child.type !== 'raw') return true;
      const raw: Raw = child;
      const match = headingMarkerPattern.exec(raw.value);
      if (!match) return true;
      node.properties.id = decodeHeadingIdentifier(match[1]);
      return false;
    });
    // mdsvex splits inline opening and closing tags into adjacent raw nodes.
    for (let index = 0; index < node.children.length - 1; index++) {
      const child = node.children[index];
      const next = node.children[index + 1];
      if (child.type !== 'raw' || next.type !== 'raw' || next.value !== '</span>') continue;
      const match = headingOpeningPattern.exec(child.value);
      if (!match) continue;
      node.properties.id = decodeHeadingIdentifier(match[1]);
      node.children.splice(index, 2);
      index--;
    }
  });
};
export default rehypeObsidianIdentifiers;

/** Reject collisions after slug generation, including explicitly authored HTML IDs. */
export const rehypeValidateObsidianIdentifiers: Plugin<[], Root> = () => (tree, file) => {
  const identifiers = new Set<string>();
  const check = (id: unknown): void => {
    if (typeof id !== 'string' || !id || id.includes('{')) return;
    if (identifiers.has(id))
      throw new Error(
        `Duplicate HTML identifier '${id}' in ${sourceFileName(file) ?? 'document'}.`,
      );
    identifiers.add(id);
  };
  visit(tree, 'element', (node) => check(node.properties.id));
  visit(tree, 'raw', (node) => {
    // Props on Svelte components are not DOM identifiers.
    const domMarkup = maskSvelteComponentTags(node.value);
    visit(fromHtml(domMarkup, { fragment: true }), 'element', (element) =>
      check(element.properties.id),
    );
  });
};
