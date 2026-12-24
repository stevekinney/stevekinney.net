import type { Nodes } from 'hast';
import { fromHtml } from 'hast-util-from-html';

export type PageHeading = { id: string; text: string };

const textOf = (node: Nodes): string => {
  if (node.type === 'text') return node.value;
  return 'children' in node ? node.children.map(textOf).join('') : '';
};

/**
 * The `h2`s of a rendered document that can be linked to, in order. A repeated `id` is left out,
 * because its link would lead to the first one.
 */
export const listPageHeadings = (html: string): PageHeading[] => {
  const headings = new Map<string, PageHeading>();
  const visit = (node: Nodes): void => {
    if (node.type === 'element' && node.tagName === 'h2') {
      const { id } = node.properties;
      const text = textOf(node).replace(/\s+/gu, ' ').trim();
      if (typeof id === 'string' && text && !headings.has(id)) headings.set(id, { id, text });
      return;
    }
    if ('children' in node) node.children.forEach(visit);
  };
  visit(fromHtml(html, { fragment: true }));
  return [...headings.values()];
};
