import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, test } from 'vitest';

import { url as canonicalSiteUrl } from '@stevekinney/utilities/metadata';

/**
 * What search engines and feed readers read, checked against the built site in
 * `applications/website/build`. Every walk over pages fails when it finds none, so it cannot pass
 * on an empty or missing build. The checks are listed in the pull request that added them, with
 * what each catches.
 */

const websiteDirectory = new URL('../applications/website/', import.meta.url);
const buildDirectory = fileURLToPath(new URL('build/', websiteDirectory));
const canonicalOrigin = new URL(canonicalSiteUrl).origin;
const personId = `${canonicalOrigin}/#person`;

type BuiltPage = {
  /** The page's route path, such as `/writing/agent-loops`. */
  route: string;
  file: string;
  html: string;
  /** The HTML without script, style and comment nodes, so only real markup is left. */
  markup: string;
  isRedirectStub: boolean;
};

const walk = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const entryPath = path.join(directory, entry.name);
      return entry.isDirectory() ? walk(entryPath) : [entryPath];
    }),
  );
  return nested.flat();
};

const routeOf = (file: string): string => {
  const relative = path.relative(buildDirectory, file).split(path.sep).join('/');
  const withoutExtension = relative.replace(/\.html$/, '');
  if (withoutExtension === 'index') return '/';
  return `/${withoutExtension.replace(/\/index$/, '')}`;
};

const stripNonMarkup = (html: string): string =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

const readText = (relativePath: string): Promise<string> =>
  readFile(path.join(buildDirectory, relativePath), 'utf8');

let pages: BuiltPage[] = [];

/** Pages that are real documents: not a redirect stub, a playground document or the 404 page. */
const contentPages = (): BuiltPage[] =>
  pages.filter((page) => !page.isRedirectStub && page.route !== '/404');

beforeAll(async () => {
  if (!existsSync(buildDirectory)) {
    throw new Error(`No build at ${buildDirectory}. Run \`bun run build\` first.`);
  }
  const files = (await walk(buildDirectory)).filter((file) => {
    const relative = path.relative(buildDirectory, file).split(path.sep).join('/');
    return (
      file.endsWith('.html') &&
      !relative.startsWith('_app/') &&
      !relative.startsWith('generated/playgrounds/')
    );
  });
  pages = await Promise.all(
    files.map(async (file) => {
      const html = await readFile(file, 'utf8');
      return {
        route: routeOf(file),
        file,
        html,
        markup: stripNonMarkup(html),
        isRedirectStub: /<meta[^>]+http-equiv=["']refresh["']/i.test(html),
      };
    }),
  );
});

describe('the build', () => {
  test('holds pages to check', () => {
    // The site has far more than this; a build that lost most of them fails here, not silently.
    expect(contentPages().length).toBeGreaterThan(900);
    expect(pages.some((page) => page.route === '/404')).toBe(true);
  });
});

describe('sitemap', () => {
  let xml = '';
  let urls: Array<{ loc: string; lastmod: string | undefined; block: string }> = [];

  beforeAll(async () => {
    xml = await readText('sitemap.xml');
    urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, block]) => ({
      block,
      loc: block.match(/<loc>([\s\S]*?)<\/loc>/)?.[1] ?? '',
      lastmod: block.match(/<lastmod>([\s\S]*?)<\/lastmod>/)?.[1],
    }));
  });

  test('lists urls', () => {
    expect(urls.length).toBeGreaterThan(900);
  });

  test('gives every url a clean loc and a lastmod, and no priority', () => {
    expect(xml).not.toContain('<priority>');
    const problems = urls.flatMap(({ loc, lastmod, block }) => {
      const found: string[] = [];
      if (loc !== loc.trim() || !loc.startsWith(`${canonicalOrigin}/`))
        found.push(`bad loc ${JSON.stringify(loc)}`);
      if (lastmod === undefined) found.push(`${loc} has no lastmod`);
      else if (lastmod !== lastmod.trim() || Number.isNaN(Date.parse(lastmod)))
        found.push(`${loc} has lastmod ${JSON.stringify(lastmod)}`);
      if (/<(?:loc|lastmod)>\s|\s<\/(?:loc|lastmod)>/.test(block)) found.push(`${loc} is padded`);
      return found;
    });
    expect(problems).toEqual([]);
  });

  test('lists every built page except the 404 page and the paginated writing index, and only those', () => {
    const sitemapRoutes = new Set(urls.map(({ loc }) => new URL(loc).pathname));
    const pageRoutes = new Set(
      contentPages()
        .map((page) => page.route)
        .filter((route) => !/^\/writing\/page\/\d+$/.test(route)),
    );

    expect([...pageRoutes].filter((route) => !sitemapRoutes.has(route)).sort()).toEqual([]);
    expect([...sitemapRoutes].filter((route) => !pageRoutes.has(route)).sort()).toEqual([]);
    expect(sitemapRoutes.size).toBe(urls.length);
  });
});

describe('headings', () => {
  // `404.html` is adapter-static's fallback: an empty shell the browser renders, so it holds no
  // heading to count. `applications/website/tests/headings.spec.ts` checks the rendered 404 page.
  test('every built page has exactly one h1', () => {
    const checked = contentPages();
    expect(checked.length).toBeGreaterThan(900);

    const wrong = checked
      .map((page) => ({ route: page.route, h1: (page.markup.match(/<h1[\s>]/gi) ?? []).length }))
      .filter(({ h1 }) => h1 !== 1);
    expect(wrong).toEqual([]);
  });
});

describe('structured data', () => {
  type Node = Record<string, unknown>;

  const isObject = (value: unknown): value is Node =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  /** Every object in the document, at any depth. */
  const allObjects = (value: unknown): Node[] => {
    if (Array.isArray(value)) return value.flatMap(allObjects);
    if (!isObject(value)) return [];
    return [value, ...Object.values(value).flatMap(allObjects)];
  };

  const typesOf = (node: Node): string[] => [node['@type']].flat().map(String);

  /** A Person that describes the author, rather than pointing at the author by @id. */
  const isFullPerson = (node: Node): boolean =>
    typesOf(node).includes('Person') &&
    Object.keys(node).some((key) => !['@id', '@type', 'name', 'url'].includes(key));

  const jsonLdOf = (page: BuiltPage): unknown[] =>
    [
      ...page.html.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
      ),
    ].map(([, source]) => JSON.parse(source));

  test('every page parses, and holds at most one full Person', () => {
    const checked = contentPages();
    expect(checked.length).toBeGreaterThan(900);

    const problems: string[] = [];
    for (const page of checked) {
      let documents: unknown[];
      try {
        documents = jsonLdOf(page);
      } catch (error) {
        problems.push(`${page.route}: JSON-LD does not parse (${String(error)})`);
        continue;
      }
      const people = documents
        .flatMap(allObjects)
        .filter((node) => typesOf(node).includes('Person'));
      if (people.filter(isFullPerson).length > 1) problems.push(`${page.route}: two full Persons`);
      for (const person of people)
        if (person['@id'] !== personId)
          problems.push(`${page.route}: a Person without the shared @id`);
    }
    expect(problems).toEqual([]);
  });

  test('the home page describes the author exactly once', () => {
    const home = pages.find((page) => page.route === '/');
    expect(home).toBeDefined();
    const people = jsonLdOf(home as BuiltPage)
      .flatMap(allObjects)
      .filter(isFullPerson);
    expect(people).toHaveLength(1);
    expect(people[0]['@id']).toBe(personId);
  });

  test('every post has a Home, Writing, post breadcrumb', () => {
    const posts = contentPages().filter((page) => /^\/writing\/[^/]+$/.test(page.route));
    expect(posts.length).toBeGreaterThan(10);

    const wrong = posts.filter((page) => {
      const breadcrumb = jsonLdOf(page)
        .flatMap(allObjects)
        .find((node) => typesOf(node).includes('BreadcrumbList'));
      const items = (breadcrumb?.itemListElement ?? []) as Array<{ item: string }>;
      return (
        items.map((entry) => entry.item).join(' ') !==
        [canonicalOrigin, `${canonicalOrigin}/writing`, `${canonicalOrigin}${page.route}`].join(' ')
      );
    });
    expect(wrong.map((page) => page.route)).toEqual([]);
  });
});

describe('feed', () => {
  test('has one entry per post, each with its full content and no relative address', async () => {
    const feed = new JSDOM(await readText('writing/rss'), { contentType: 'application/xml' }).window
      .document;
    const entries = [...feed.getElementsByTagName('entry')];
    const posts = contentPages().filter((page) => /^\/writing\/[^/]+$/.test(page.route));

    expect(posts.length).toBeGreaterThan(10);
    expect(entries.length).toBe(posts.length);

    const problems: string[] = [];
    for (const entry of entries) {
      const id = entry.getElementsByTagName('id')[0]?.textContent ?? '';
      const content = entry.getElementsByTagName('content')[0];
      const html = content?.textContent ?? '';
      if (content?.getAttribute('type') !== 'html') problems.push(`${id}: content is not html`);
      if (html.replace(/<[^>]*>/g, '').trim().length < 100)
        problems.push(`${id}: content is empty or a stub`);
      for (const [, address] of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g))
        if (!/^(?:https?:\/\/|mailto:|tel:|data:)/.test(address))
          problems.push(`${id}: relative address ${address}`);
      for (const [, set] of html.matchAll(/\ssrcset="([^"]*)"/g))
        for (const candidate of set.split(/,\s+/))
          if (!/^https?:\/\//.test(candidate.trim())) problems.push(`${id}: relative srcset`);
      if (!entry.getElementsByTagName('summary')[0]?.textContent)
        problems.push(`${id}: no summary`);
    }
    expect(problems).toEqual([]);
  });
});

describe('security.txt', () => {
  test('is served at both addresses, identically, and has not expired', async () => {
    const wellKnown = await readText('.well-known/security.txt');
    const root = await readText('security.txt');

    expect(root).toBe(wellKnown);
    const expires = new Date(wellKnown.match(/^Expires: (.+)$/m)?.[1] ?? 'missing');
    expect(Number.isNaN(expires.getTime())).toBe(false);
    expect(expires.getTime()).toBeGreaterThan(Date.now());
    // RFC 9116 recommends less than a year.
    expect(expires.getTime()).toBeLessThan(Date.now() + 366 * 24 * 60 * 60 * 1000);
    expect(wellKnown).toMatch(/^Contact: \S+$/m);
  });
});

describe('robots.txt', () => {
  test('allows everything, states the content signals, and names the sitemap', async () => {
    const lines = (await readText('robots.txt'))
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));

    expect(lines).toContain('User-agent: *');
    expect(lines).toContain('Allow: /');
    expect(
      lines.filter((line) => /^disallow:/i.test(line) && line.replace(/^disallow:/i, '').trim()),
    ).toEqual([]);
    expect(lines).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=yes');
    expect(lines).toContain(`Sitemap: ${canonicalOrigin}/sitemap.xml`);
    // The signal belongs to the group it describes.
    expect(lines.indexOf('Content-Signal: search=yes, ai-input=yes, ai-train=yes')).toBeGreaterThan(
      lines.indexOf('User-agent: *'),
    );
  });

  test('no placeholder web app manifest is published or linked', async () => {
    expect(existsSync(path.join(buildDirectory, 'manifest.json'))).toBe(false);
    expect(contentPages().filter((page) => /rel=["']manifest["']/.test(page.markup))).toEqual([]);
  });
});

describe('experiments', () => {
  const MINIMUM_SERVER_TEXT = 1500;
  const MINIMUM_SECTION_TEXT = 100;

  const text = (element: Element): string =>
    (element.textContent ?? '').replace(/\s+/g, ' ').trim();

  /** The text of an element with every lazy placeholder taken out of it. */
  const textWithoutPlaceholders = (element: Element): string => {
    const clone = element.cloneNode(true) as Element;
    for (const placeholder of clone.querySelectorAll('[data-lazy-placeholder]'))
      placeholder.remove();
    return text(clone);
  };

  test('each page explains itself in its server HTML, with only the widgets left to load', () => {
    const experimentPages = contentPages().filter((page) =>
      /^\/experiments\/[^/]+$/.test(page.route),
    );
    expect(experimentPages.length).toBeGreaterThanOrEqual(10);

    const problems: string[] = [];
    for (const page of experimentPages) {
      const document = new JSDOM(page.html).window.document;
      const main = document.querySelector('main');
      if (!main) {
        problems.push(`${page.route}: no main`);
        continue;
      }
      if (textWithoutPlaceholders(main).length < MINIMUM_SERVER_TEXT)
        problems.push(
          `${page.route}: under ${MINIMUM_SERVER_TEXT} characters outside placeholders`,
        );

      for (const placeholder of main.querySelectorAll('[data-lazy-placeholder]')) {
        const section = placeholder.closest('section');
        if (!section) {
          problems.push(`${page.route}: "${text(placeholder)}" is not inside a section`);
          continue;
        }
        if (!section.querySelector('h2, h3'))
          problems.push(`${page.route}: the section around "${text(placeholder)}" has no heading`);
        if (textWithoutPlaceholders(section).length < MINIMUM_SECTION_TEXT)
          problems.push(`${page.route}: the section around "${text(placeholder)}" has no prose`);
      }
    }
    expect(problems).toEqual([]);
  });
});
