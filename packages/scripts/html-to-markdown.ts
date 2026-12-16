import { fromHtml } from 'hast-util-from-html';
import type { Element, Nodes } from 'hast';

/**
 * A small HTML to Markdown converter for the pages that have no Markdown source (experiments,
 * privacy, terms and any page added later). It reads the rendered `<main>`, so a new page gets a
 * twin with no extra work. It handles the elements prose pages use and drops what an agent cannot
 * use: scripts, styles, inline graphics, form controls and anything hidden.
 */

const SKIPPED_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'button',
  'input',
  'select',
  'textarea',
  'dialog',
  'nav',
  'form',
]);

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'main',
  'figure',
  'figcaption',
  'details',
  'summary',
  'dl',
  'dt',
  'dd',
  'address',
  'fieldset',
]);

export type ConversionOptions = {
  /** Where root-relative links and images point, such as `https://stevekinney.com`. */
  origin: string;
};

const classNames = (element: Element): string[] => {
  const value = element.properties?.className;
  return Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];
};

const isHidden = (element: Element): boolean => {
  if (element.properties?.hidden !== undefined && element.properties.hidden !== false) return true;
  // hast types aria-hidden as the attribute's string, but a tree built in code can hold a boolean.
  const ariaHidden: unknown = element.properties?.ariaHidden;
  return ariaHidden === 'true' || ariaHidden === true;
};

const collapse = (text: string): string => text.replace(/\s+/gu, ' ');

const textOf = (node: Nodes): string => {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') {
    if (SKIPPED_TAGS.has(node.tagName) || isHidden(node)) return '';
    return node.children.map(textOf).join('');
  }
  return 'children' in node ? (node.children as Nodes[]).map(textOf).join('') : '';
};

const absolute = (target: string, origin: string): string => {
  if (!target || target.startsWith('#') || /^[a-z][a-z\d+.-]*:/iu.test(target)) return target;
  if (target.startsWith('//')) return `https:${target}`;
  if (target.startsWith('/')) return `${origin}${target}`;
  return target;
};

const escapeLinkText = (text: string): string => text.replace(/([[\]])/gu, '\\$1');
const wrapTarget = (target: string): string => (/[\s()<>]/u.test(target) ? `<${target}>` : target);

type Context = { origin: string };

const inline = (nodes: Nodes[], context: Context): string =>
  nodes.map((node) => inlineNode(node, context)).join('');

const inlineNode = (node: Nodes, context: Context): string => {
  if (node.type === 'text') return collapse(node.value);
  if (node.type !== 'element') return '';
  if (SKIPPED_TAGS.has(node.tagName) || isHidden(node)) return '';

  switch (node.tagName) {
    case 'br':
      return '  \n';
    case 'a': {
      const text = inline(node.children, context).trim();
      const href = typeof node.properties?.href === 'string' ? node.properties.href : '';
      if (!text) return '';
      return href
        ? `[${escapeLinkText(text)}](${wrapTarget(absolute(href, context.origin))})`
        : text;
    }
    case 'img': {
      const source = typeof node.properties?.src === 'string' ? node.properties.src : '';
      const alt = typeof node.properties?.alt === 'string' ? node.properties.alt : '';
      return source
        ? `![${escapeLinkText(alt)}](${wrapTarget(absolute(source, context.origin))})`
        : '';
    }
    case 'strong':
    case 'b': {
      const text = inline(node.children, context).trim();
      return text ? `**${text}**` : '';
    }
    case 'em':
    case 'i': {
      const text = inline(node.children, context).trim();
      return text ? `_${text}_` : '';
    }
    case 'code': {
      const text = textOf(node);
      const fence = text.includes('`') ? '``' : '`';
      return text ? `${fence}${text.trim()}${fence}` : '';
    }
    default:
      return inline(node.children, context);
  }
};

const indent = (text: string, spaces: string): string =>
  text
    .split('\n')
    .map((line) => (line ? `${spaces}${line}` : line))
    .join('\n');

const listItems = (list: Element, context: Context): string => {
  const ordered = list.tagName === 'ol';
  return list.children
    .filter((child): child is Element => child.type === 'element' && child.tagName === 'li')
    .map((item, index) => {
      const marker = ordered ? `${index + 1}. ` : '- ';
      // Keep a nested list tight against the item text it belongs to.
      const body = blocks(item.children, context)
        .trim()
        .replace(/\n\n(?=(?:- |\d+\. ))/gu, '\n');
      return `${marker}${indent(body, ' '.repeat(marker.length)).slice(marker.length)}`;
    })
    .join('\n');
};

const tableRows = (table: Element): Element[] => {
  const rows: Element[] = [];
  const walk = (node: Element): void => {
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (child.tagName === 'tr') rows.push(child);
      else walk(child);
    }
  };
  walk(table);
  return rows;
};

const tableMarkdown = (table: Element, context: Context): string => {
  const rows = tableRows(table).map((row) =>
    row.children
      .filter(
        (cell): cell is Element =>
          cell.type === 'element' && (cell.tagName === 'td' || cell.tagName === 'th'),
      )
      .map((cell) => inline(cell.children, context).trim().replace(/\|/gu, '\\|') || ' '),
  );
  const [header, ...body] = rows;
  if (!header) return '';
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...body.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
};

const blockNode = (node: Nodes, context: Context): string => {
  if (node.type === 'text') {
    const text = collapse(node.value).trim();
    return text ? `${text}\n\n` : '';
  }
  if (node.type !== 'element') return '';
  if (SKIPPED_TAGS.has(node.tagName) || isHidden(node)) return '';

  const tag = node.tagName;
  if (/^h[1-6]$/u.test(tag)) {
    const text = inline(node.children, context).trim();
    return text ? `${'#'.repeat(Number(tag[1]))} ${text}\n\n` : '';
  }
  if (tag === 'p' || tag === 'figcaption' || tag === 'dt' || tag === 'summary') {
    const text = inline(node.children, context).trim();
    return text ? `${text}\n\n` : '';
  }
  if (tag === 'ul' || tag === 'ol') return `${listItems(node, context)}\n\n`;
  if (tag === 'pre') {
    const code = node.children.find(
      (child): child is Element => child.type === 'element' && child.tagName === 'code',
    );
    const language =
      classNames(code ?? node)
        .find((name) => name.startsWith('language-'))
        ?.slice('language-'.length) ?? '';
    const text = textOf(code ?? node).replace(/\n+$/u, '');
    const fence = text.includes('```') ? '````' : '```';
    return text ? `${fence}${language}\n${text}\n${fence}\n\n` : '';
  }
  if (tag === 'blockquote') {
    const body = blocks(node.children, context).trim();
    return body
      ? `${body
          .split('\n')
          .map((line) => (line ? `> ${line}` : '>'))
          .join('\n')}\n\n`
      : '';
  }
  if (tag === 'table') {
    const table = tableMarkdown(node, context);
    return table ? `${table}\n\n` : '';
  }
  if (tag === 'hr') return '---\n\n';
  if (BLOCK_TAGS.has(tag) || tag === 'body' || tag === 'html' || tag === 'li') {
    return blocks(node.children, context);
  }

  // Anything else is inline content that sits among blocks (a link, an emphasised run).
  const text = inline([node], context).trim();
  return text ? `${text}\n\n` : '';
};

/** Runs of inline nodes between blocks become one paragraph; blocks stand alone. */
const blocks = (nodes: Nodes[], context: Context): string => {
  let output = '';
  let run: Nodes[] = [];
  const flush = (): void => {
    const text = inline(run, context).trim();
    if (text) output += `${text}\n\n`;
    run = [];
  };
  const isBlock = (node: Nodes): boolean =>
    node.type === 'element' &&
    (/^h[1-6]$/u.test(node.tagName) ||
      BLOCK_TAGS.has(node.tagName) ||
      ['ul', 'ol', 'pre', 'blockquote', 'table', 'hr', 'li'].includes(node.tagName));
  for (const node of nodes) {
    if (isBlock(node)) {
      flush();
      output += blockNode(node, context);
    } else if (node.type === 'text' || node.type === 'element') {
      run.push(node);
    }
  }
  flush();
  return output;
};

export const htmlToMarkdown = (html: string, options: ConversionOptions): string =>
  blocks(fromHtml(html, { fragment: true }).children, { origin: options.origin })
    .replace(/\n{3,}/gu, '\n\n')
    .trim();

const findElement = (
  node: Nodes,
  predicate: (element: Element) => boolean,
): Element | undefined => {
  if (node.type === 'element' && predicate(node)) return node;
  if ('children' in node) {
    for (const child of node.children as Nodes[]) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
  }
  return undefined;
};

export type PageSummary = {
  title: string;
  description: string;
  canonical: string;
  markdown: string;
};

/** Reads a built page: its metadata from `<head>` and its content from `<main>`. */
export const summarizePage = (html: string, options: ConversionOptions): PageSummary | null => {
  const tree = fromHtml(html);
  const main = findElement(tree, (element) => element.tagName === 'main');
  if (!main) return null;

  const meta = (name: string): string => {
    const element = findElement(
      tree,
      (candidate) => candidate.tagName === 'meta' && candidate.properties?.name === name,
    );
    return typeof element?.properties?.content === 'string' ? element.properties.content : '';
  };
  const canonical = findElement(
    tree,
    (element) =>
      element.tagName === 'link' &&
      (Array.isArray(element.properties?.rel)
        ? element.properties.rel.includes('canonical')
        : element.properties?.rel === 'canonical'),
  );
  const heading = findElement(main, (element) => element.tagName === 'h1');
  const titleElement = findElement(tree, (element) => element.tagName === 'title');

  const body = blocks(main.children, { origin: options.origin })
    .replace(/\n{3,}/gu, '\n\n')
    .trim();

  return {
    title: collapse(textOf(heading ?? titleElement ?? main)).trim(),
    description: collapse(meta('description')).trim(),
    canonical: typeof canonical?.properties?.href === 'string' ? canonical.properties.href : '',
    markdown: heading ? body.replace(/^# [^\n]*\n*/u, '') : body,
  };
};
