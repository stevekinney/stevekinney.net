import { describe, expect, it } from 'vitest';

import { readGeneratedObsidianContentAsync } from '@stevekinney/markdown/obsidian-preprocessor';
import path from 'node:path';

import { experiments } from '$lib/experiments/registry';

import { getGeneratedContent } from './content';
import { absolutizeMarkdownLinks } from './markdown-links';
import { decodePublishedMarkdown, stripFrontmatter } from './load-raw-content';

const published = await readGeneratedObsidianContentAsync(
  path.resolve(process.cwd(), '.generated', 'obsidian-content.json'),
);
const routes = new Set(Object.keys(getGeneratedContent().routes));
const experimentPaths = new Set(experiments.map((experiment) => experiment.path));
const staticPages = new Set([
  '/',
  '/writing',
  '/courses',
  '/projects',
  '/experiments',
  '/privacy',
  '/terms',
  '/writing/rss',
  '/sitemap.xml',
  '/llms.txt',
  '/llms-full.txt',
]);

describe('every published document', () => {
  const results = Object.entries(published.documents).flatMap(([sourcePath, document]) =>
    document.diagnostics.length || !/^(writing|courses|projects)\//u.test(sourcePath)
      ? []
      : [
          {
            sourcePath,
            ...absolutizeMarkdownLinks(
              stripFrontmatter(
                decodePublishedMarkdown(document.markdown, sourcePath, published.publicationIndex),
              ),
              sourcePath,
            ),
          },
        ],
  );

  it('covers the real documents', () => {
    expect(results.length).toBeGreaterThan(900);
  });

  it('leaves no relative target behind', () => {
    const left = results.flatMap((result) =>
      result.unresolved.map((target) => `${result.sourcePath}: ${target}`),
    );
    expect(left).toEqual([]);
  });

  it('maps every internal link to a known route', () => {
    const origin = 'https://stevekinney.com';
    let checked = 0;
    const unknown = results.flatMap((result) =>
      [...result.markdown.matchAll(/\]\(<?(https:\/\/stevekinney\.com[^)>\s]*)/gu)].flatMap(
        (match) => {
          checked++;
          const target = new URL(match[1] ?? '');
          const route = target.pathname.length > 1 ? target.pathname.replace(/\/$/u, '') : '/';
          return routes.has(route) || staticPages.has(route) || experimentPaths.has(route)
            ? []
            : [`${result.sourcePath}: ${origin}${route}`];
        },
      ),
    );
    // Guards against a pattern that silently matches nothing.
    expect(checked).toBeGreaterThan(1000);
    expect(unknown).toEqual([]);
  });
});
