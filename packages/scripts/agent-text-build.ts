#!/usr/bin/env bun
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { markdownTwinPath } from '@stevekinney/utilities/agent-text-paths';
import { url as siteOrigin } from '@stevekinney/utilities/metadata';

import { websiteBuildRoot } from './content-paths.ts';
import { summarizePage } from './html-to-markdown.ts';

/**
 * Every built HTML page has a Markdown twin. SvelteKit prerenders the twins that have a source
 * (posts, courses, lessons, projects and the listing pages). This step runs after the Vite build and
 * writes a twin from the rendered `<main>` for every page that still has none: experiments,
 * privacy, terms and any page added later, with no per-page work.
 */

export const PLAYGROUND_DIRECTORY = 'generated/playgrounds/';
const NOT_FOUND_PAGE = '404.html';

const isRedirectStub = (html: string): boolean => /<meta[^>]+http-equiv=["']?refresh/iu.test(html);

/** The URL path a built HTML file answers at: `x.html` and `x/index.html` are `/x`. */
export const pagePathForHtmlFile = (relativeFile: string): string => {
  const withoutExtension = relativeFile.replace(/\.html$/u, '');
  if (withoutExtension === 'index') return '/';
  return `/${withoutExtension.replace(/\/index$/u, '')}`;
};

export type BuiltPage = { pagePath: string; file: string };

/**
 * Every built HTML page that is a real page: not a redirect stub, the 404 page, or a playground
 * document (those are sandboxed examples embedded by other pages, never visited on their own).
 */
export const findBuiltPages = async (buildRoot: string): Promise<BuiltPage[]> => {
  const entries = await readdir(buildRoot, { recursive: true, withFileTypes: true });
  const pages: BuiltPage[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(buildRoot, file).split(path.sep).join('/');
    if (relative === NOT_FOUND_PAGE || relative.startsWith(PLAYGROUND_DIRECTORY)) continue;
    if (isRedirectStub(await readFile(file, 'utf8'))) continue;
    pages.push({ pagePath: pagePathForHtmlFile(relative), file });
  }
  return pages.sort((left, right) => left.pagePath.localeCompare(right.pagePath));
};

const fileExists = (file: string): Promise<boolean> =>
  readFile(file).then(
    () => true,
    () => false,
  );

export const twinFileFor = (buildRoot: string, pagePath: string): string =>
  path.join(buildRoot, markdownTwinPath(pagePath));

export const renderTwinFromHtml = (html: string, pagePath: string): string | null => {
  const summary = summarizePage(html, { origin: siteOrigin });
  if (!summary) return null;
  const canonical = summary.canonical || `${siteOrigin}${pagePath === '/' ? '/' : pagePath}`;
  return `${[
    `# ${summary.title}`,
    '',
    ...(summary.description ? [`> ${summary.description}`, ''] : []),
    `Canonical: ${canonical}`,
    '',
    summary.markdown,
  ]
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()}\n`;
};

/** Writes a twin for each built page that has none, and returns the pages it wrote. */
export const writeMissingTwins = async (buildRoot = websiteBuildRoot): Promise<string[]> => {
  const pages = await findBuiltPages(buildRoot);
  if (pages.length === 0) {
    throw new Error(`No built HTML pages under ${buildRoot}; the build output is empty.`);
  }

  const written: string[] = [];
  for (const { pagePath, file } of pages) {
    const twin = twinFileFor(buildRoot, pagePath);
    if (await fileExists(twin)) continue;
    const markdown = renderTwinFromHtml(await readFile(file, 'utf8'), pagePath);
    if (!markdown) {
      throw new Error(`${pagePath} has no <main> element to build a Markdown twin from.`);
    }
    await mkdir(path.dirname(twin), { recursive: true });
    await writeFile(twin, markdown);
    written.push(pagePath);
  }
  return written;
};

if (import.meta.main) {
  try {
    const written = await writeMissingTwins();
    console.log(`Wrote ${written.length} Markdown twins from built HTML: ${written.join(', ')}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
