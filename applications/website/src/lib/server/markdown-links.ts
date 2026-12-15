import { fixMarkdownUrls } from '@stevekinney/markdown/remark-fix-urls';
import { url as siteOrigin } from '@stevekinney/utilities/metadata';
import type { Definition, Image, Link, Root } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { VFile } from 'vfile';

/**
 * Makes every link and image target in a Markdown document absolute, for the plain-text files
 * agents read (twins, `llms.txt`, `llms-full.txt`), where `./other.md` and `/courses/x` mean nothing.
 *
 * The HTML pipeline already knows how to turn `./other.md` into a route: `fixMarkdownUrls` is the
 * same remark plugin `svelte.config.ts` runs, applied here to a parsed copy so there is one
 * resolver. The edits are then spliced into the source by position, which leaves every other byte
 * alone. Code (fenced and inline) is never parsed as a link, so it stays untouched.
 */

/** Content roots, as the HTML pipeline names them; the route root is each one's last segment. */
const CONTENT_ROOTS = ['/repository/writing', '/repository/courses', '/repository/projects'];

const markdownParser = unified().use(remarkParse).use(remarkGfm);

const SCHEME = /^[a-z][a-z\d+.-]*:/iu;

type Edit = { start: number; end: number; replacement: string };

export type AbsolutizedMarkdown = {
  markdown: string;
  /** Targets that are neither absolute nor resolvable to a route, left as written. */
  unresolved: string[];
};

/** Offsets of a destination within a node's source text, angle brackets included. */
const destinationSpan = (raw: string, from: number): [number, number] | undefined => {
  let start = from;
  while (start < raw.length && /\s/u.test(raw[start] ?? '')) start++;
  if (raw[start] === '<') {
    let end = start + 1;
    while (end < raw.length && raw[end] !== '>') end += raw[end] === '\\' ? 2 : 1;
    return end < raw.length ? [start, end + 1] : undefined;
  }
  let end = start;
  let depth = 0;
  while (end < raw.length) {
    const character = raw[end] ?? '';
    if (character === '\\') {
      end += 2;
      continue;
    }
    if (character === '(') depth++;
    else if (character === ')') {
      if (!depth) break;
      depth--;
    } else if (/\s/u.test(character) && !depth) break;
    end++;
  }
  return end > start ? [start, end] : undefined;
};

const inlineDestinationStart = (node: Link | Image, raw: string, nodeStart: number): number => {
  const lastChild = 'children' in node ? node.children.at(-1) : undefined;
  const searchFrom = (lastChild?.position?.end.offset ?? nodeStart) - nodeStart;
  const opener = raw.indexOf('](', searchFrom);
  return opener < 0 ? -1 : opener + 2;
};

const definitionDestinationStart = (raw: string): number => {
  const match = /^\s{0,3}\[(?:[^\]\\]|\\.)*\]:\s*/u.exec(raw);
  return match ? match[0].length : -1;
};

const canonicalPath = (target: string): string => {
  const match = /^([^?#]*)(.*)$/su.exec(target);
  const path = match?.[1] ?? target;
  const rest = match?.[2] ?? '';
  const trimmed = path.length > 1 ? path.replace(/\/+$/u, '') || '/' : path;
  return `${trimmed}${rest}`;
};

/** The absolute form of a target, or `undefined` when it needs no edit or cannot be resolved. */
const absoluteTarget = (original: string, resolved: string): string | undefined | null => {
  if (original.startsWith('//')) return `https:${original}`;
  if (SCHEME.test(original) || original.startsWith('#')) return undefined;
  if (resolved.startsWith('/') && !resolved.startsWith('//')) {
    return `${siteOrigin}${canonicalPath(resolved)}`;
  }
  return null;
};

const wrapDestination = (target: string, wasAngled: boolean): string =>
  wasAngled || /[\s()<>]/u.test(target) ? `<${target}>` : target;

const HTML_ATTRIBUTE = /(?<=[\s"'])(href|src)\s*=\s*(["'])([^"']*)\2/giu;

export const absolutizeMarkdownLinks = (
  markdown: string,
  sourcePath: string,
): AbsolutizedMarkdown => {
  const tree = markdownParser.parse(markdown) as Root;
  const originals = new Map<Link | Definition, string>();
  visit(tree, ['link', 'definition'], (node) => {
    originals.set(node as Link | Definition, (node as Link | Definition).url);
  });

  // The same transform the HTML pipeline applies; it mutates `url` on links and definitions only.
  fixMarkdownUrls(CONTENT_ROOTS)(
    tree,
    new VFile({ path: `/repository/${sourcePath}`, cwd: '/repository' }),
    () => {},
  );

  const edits: Edit[] = [];
  const unresolved: string[] = [];

  const rewrite = (
    original: string,
    resolved: string,
    destinationStart: number,
    raw: string,
    nodeStart: number,
  ): void => {
    if (!original) return;
    const target = absoluteTarget(original, resolved);
    if (target === undefined) return;
    if (target === null) {
      unresolved.push(original);
      return;
    }
    const span = destinationStart < 0 ? undefined : destinationSpan(raw, destinationStart);
    if (!span) return;
    edits.push({
      start: nodeStart + span[0],
      end: nodeStart + span[1],
      replacement: wrapDestination(target, raw[span[0]] === '<'),
    });
  };

  visit(tree, ['link', 'image', 'definition', 'html'], (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    const raw = markdown.slice(start, end);

    if (node.type === 'html') {
      for (const match of raw.matchAll(HTML_ATTRIBUTE)) {
        const value = match[3] ?? '';
        const target = absoluteTarget(value, value);
        if (target === undefined) continue;
        if (target === null) {
          unresolved.push(value);
          continue;
        }
        const valueStart = match.index + match[0].length - 1 - value.length;
        edits.push({
          start: start + valueStart,
          end: start + valueStart + value.length,
          replacement: target,
        });
      }
      return;
    }

    if (node.type === 'definition') {
      rewrite(
        originals.get(node) ?? node.url,
        node.url,
        definitionDestinationStart(raw),
        raw,
        start,
      );
      return;
    }

    if (node.type !== 'link' && node.type !== 'image') return;
    const original = node.type === 'link' ? (originals.get(node) ?? node.url) : node.url;
    rewrite(original, node.url, inlineDestinationStart(node, raw, start), raw, start);
  });

  const result = edits
    .sort((left, right) => right.start - left.start)
    .reduce(
      (text, edit) => text.slice(0, edit.start) + edit.replacement + text.slice(edit.end),
      markdown,
    );
  return { markdown: result, unresolved };
};
