import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import {
  describedByPath,
  markdownTwinPath,
  normalizePagePath,
  pagePathForTwin,
} from '@stevekinney/utilities/agent-text-paths';
import { url as canonicalSiteUrl } from '@stevekinney/utilities/metadata';

import { findBuiltPages } from '../packages/scripts/agent-text-build.ts';
import {
  markdownRewriteSkippedPaths,
  markdownRewriteSkippedPrefixes,
} from '../packages/scripts/zone-rules/zone-rules.ts';

/**
 * Facts about the built site's agent-facing text: the Markdown twins, the `llms.txt` indexes, their
 * links, the head links that point at them and the sizes Cloudflare allows. Header and redirect
 * behavior is only observable through the Wrangler preview, so `agent-text.spec.ts` in
 * `applications/website/tests` covers it.
 *
 * Read `build/`, so run `bun run test:build-output` or build first.
 */

const buildDirectory = fileURLToPath(new URL('../applications/website/build/', import.meta.url));
const MAXIMUM_FILE_BYTES = 25 * 1024 * 1024;
const MAXIMUM_COURSE_INDEX_BYTES = 50_000;
const MAXIMUM_HEADER_RULES = 100;

const walk = async (directory: string): Promise<string[]> =>
  (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(buildDirectory, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/'),
    )
    .sort();

const files: string[] = await walk(buildDirectory).catch(() => []);
if (files.length === 0) {
  throw new Error(`No build output at ${buildDirectory}. Run \`bun run build\` first.`);
}

const pages = await findBuiltPages(buildDirectory);
const twinFiles = files.filter((file) => file.endsWith('.md'));
const indexFiles = files.filter((file) => /(^|\/)llms(-full)?\.txt$/u.test(file));

const read = (file: string): Promise<string> => readFile(path.join(buildDirectory, file), 'utf8');

/** Link and image targets outside fenced and inline code, in the text and in raw HTML. */
const linkTargets = (markdown: string): string[] => {
  const targets: string[] = [];
  let fence: string | null = null;
  const prose: string[] = [];
  for (const line of markdown.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    prose.push(line.replace(/(`+)[^`\n]*?\1/gu, ''));
  }
  const text = prose.join('\n');
  for (const match of text.matchAll(/\]\(\s*(?:<([^>\n]*)>|([^)\s]*))/gu)) {
    targets.push(match[1] ?? match[2] ?? '');
  }
  for (const match of text.matchAll(/^ {0,3}\[[^\]\n]+\]:\s*(?:<([^>\n]*)>|(\S+))/gmu)) {
    targets.push(match[1] ?? match[2] ?? '');
  }
  for (const match of text.matchAll(/\b(?:href|src)\s*=\s*["']([^"']*)["']/giu)) {
    targets.push(match[1] ?? '');
  }
  return targets.filter(Boolean);
};

const isAbsoluteTarget = (target: string): boolean =>
  /^https?:\/\//u.test(target) || target.startsWith('#') || target.startsWith('mailto:');

describe('twins', () => {
  test('the build holds pages and twins, so nothing below passes vacuously', () => {
    expect(pages.length).toBeGreaterThan(900);
    expect(twinFiles.length).toBeGreaterThan(900);
  });

  test('every HTML page except 404 has a twin, and every twin has a page', () => {
    const expected = pages.map((page) => markdownTwinPath(page.pagePath)).sort();
    const actual = twinFiles.map((file) => `/${file}`).sort();

    expect(actual).toEqual(expected);
  });

  test('every built HTML file is a page, 404, a playground document or a redirect stub', async () => {
    // Enumerated independently of findBuiltPages, so a page that function wrongly drops is caught.
    const pagePaths = new Set(pages.map((page) => page.file));
    const unexplained: string[] = [];
    for (const file of files.filter((name) => name.endsWith('.html'))) {
      if (file === '404.html' || file.startsWith('generated/playgrounds/')) continue;
      if (pagePaths.has(path.join(buildDirectory, file))) continue;
      if (!/<meta[^>]+http-equiv=["']?refresh/iu.test(await read(file))) unexplained.push(file);
    }
    expect(unexplained).toEqual([]);
  });

  test('every twin opens with a title, a description and its own canonical URL', async () => {
    const problems: string[] = [];
    for (const file of twinFiles) {
      const pagePath = pagePathForTwin(`/${file}`);
      const text = await read(file);
      const canonical = `${canonicalSiteUrl}${pagePath === '/' ? '/' : pagePath}`;
      if (!/^# \S[^\n]*\n\n(> [^\n]+\n\n)?Canonical: /u.test(text))
        problems.push(`${file}: header`);
      if (!text.includes(`\nCanonical: ${canonical}\n`)) problems.push(`${file}: canonical`);
    }
    expect(problems).toEqual([]);
  });
});

describe('links', () => {
  test('every link and image target in every twin and llms file is absolute', async () => {
    const relative: string[] = [];
    let checked = 0;
    for (const file of [...twinFiles, ...indexFiles]) {
      for (const target of linkTargets(await read(file))) {
        checked++;
        if (!isAbsoluteTarget(target)) relative.push(`${file}: ${target}`);
      }
    }

    expect(checked).toBeGreaterThan(10_000);
    expect(relative).toEqual([]);
  });

  test('the link that used to 404 now points at the real page', async () => {
    const text = await read('writing/build-temporal-workflow.md');
    expect(text).toContain(`](${canonicalSiteUrl}/writing/cursor-rules-temporal-typescript)`);
    expect(files).toContain('writing/cursor-rules-temporal-typescript.html');
  });
});

describe('llms.txt indexes', () => {
  const courseIndexes = indexFiles.filter((file) => /^courses\/[^/]+\/llms\.txt$/u.test(file));

  test('no per-page llms.txt remains outside the site and course indexes', () => {
    const allowed = /^(?:courses\/[^/]+\/)?llms(?:-full)?\.txt$|^llms(?:-full)?\.txt$/u;
    expect(indexFiles.filter((file) => !allowed.test(file))).toEqual([]);
    expect(indexFiles).toContain('llms.txt');
    expect(indexFiles).toContain('llms-full.txt');
    expect(courseIndexes.length).toBeGreaterThan(0);
  });

  test('every course has an index under 50,000 bytes and its own full text', async () => {
    for (const file of courseIndexes) {
      expect((await stat(path.join(buildDirectory, file))).size, file).toBeLessThan(
        MAXIMUM_COURSE_INDEX_BYTES,
      );
      expect(files, file).toContain(file.replace('llms.txt', 'llms-full.txt'));
    }
  });

  test('every sitemap URL is reachable from /llms.txt or a course index', async () => {
    const sitemap = await read('sitemap.xml');
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)]
      .map((match) => new URL(match[1] ?? ''))
      .filter((location) => !location.pathname.endsWith('.jpg'));
    const indexText = (
      await Promise.all(['llms.txt', ...courseIndexes].map((file) => read(file)))
    ).join('\n');

    expect(locations.length).toBeGreaterThan(900);
    const unreachable = locations
      .map(
        (location) =>
          `${canonicalSiteUrl}${markdownTwinPath(normalizePagePath(location.pathname))}`,
      )
      .filter((twin) => !indexText.includes(`](${twin})`));
    expect(unreachable).toEqual([]);
  });

  test('/llms-full.txt links each course full text instead of holding it', async () => {
    const full = await read('llms-full.txt');
    for (const file of courseIndexes) {
      const course = file.split('/')[1];
      expect(full).toContain(`](${canonicalSiteUrl}/courses/${course}/llms-full.txt)`);
    }
    expect(full).not.toMatch(/^URL: https:\/\/[^/]+\/courses\//mu);
  });
});

describe('head links', () => {
  const linkAttributes = (head: string, relation: string): Map<string, string>[] =>
    [...head.matchAll(/<link\b[^>]*>/gu)]
      .map((tag) => tag[0])
      .map(
        (tag) =>
          new Map(
            [...tag.matchAll(/([\w-]+)="([^"]*)"/gu)].map((match) => [
              match[1] ?? '',
              match[2] ?? '',
            ]),
          ),
      )
      .filter((attributes) => attributes.get('rel') === relation);

  test('every page names its twin and the llms.txt that describes it, and both exist', async () => {
    const problems: string[] = [];
    for (const { pagePath, file } of pages) {
      const head = (await readFile(file, 'utf8')).split('</head>')[0] ?? '';
      const twin = linkAttributes(head, 'alternate').find(
        (attributes) => attributes.get('type') === 'text/markdown',
      );
      const described = linkAttributes(head, 'describedby')[0];

      if (twin?.get('href') !== markdownTwinPath(pagePath)) {
        problems.push(`${pagePath}: alternate ${twin?.get('href')}`);
      }
      if (described?.get('href') !== describedByPath(pagePath)) {
        problems.push(`${pagePath}: describedby ${described?.get('href')}`);
      }
      for (const target of [twin?.get('href'), described?.get('href')]) {
        if (target && !files.includes(target.slice(1)))
          problems.push(`${pagePath}: ${target} missing`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('redirects', () => {
  /**
   * The zone rewrites an extensionless request that accepts Markdown to its path plus `.md` before
   * `_redirects` runs ("Cloudflare zone rules" in the root CLAUDE.md), so an exact redirect from an
   * extensionless path needs a `.md` companion, or that request answers 404. The companion lands on
   * the target's twin when the target is a page, and on the target itself otherwise, such as the
   * feed. Catches a redirect added without its companion. Review on 2027-06-15.
   */
  test('every exact extensionless redirect has a .md companion that lands on Markdown', async () => {
    const rules = (await read('_redirects'))
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => {
        const [source = '', target = '', status = ''] = line.split(/\s+/u);
        return { source, target, status };
      });
    const bySource = new Map(rules.map((rule) => [rule.source, rule]));
    const problems: string[] = [];
    for (const { source, target, status } of rules) {
      if (/[:*.]/u.test(source) || source.endsWith('/')) continue;
      const companion = bySource.get(`${source}.md`);
      const twin = markdownTwinPath(target);
      const expected = twinFiles.includes(twin.slice(1)) ? twin : target;
      if (companion?.target !== expected || companion.status !== status)
        problems.push(`${source}.md should send ${status} to ${expected}`);
    }
    expect(problems).toEqual([]);
  });
});

describe('the Markdown rewrite', () => {
  /**
   * The zone's `Accept: text/markdown` rewrite skips these exact paths and prefixes, besides any
   * path with a dot or a trailing slash. Both come from its expression in
   * `packages/scripts/zone-rules/zone-rules.json`, which `bun run zone:check` compares with the zone.
   */
  const skippedByName = markdownRewriteSkippedPaths();
  const skippedPrefixes = markdownRewriteSkippedPrefixes();

  /**
   * The rewrite sends every other path to its twin, and only a page has one, so a file served at
   * such a path answers 404 to a Markdown request unless the rule names it. Catches a new file at
   * an extensionless path, such as another feed, and a named path the build no longer serves. When
   * it fails, change the rule in zone-rules.json and in the zone together. Review on 2027-06-15.
   */
  test('every file at a path the rewrite would send to a twin is one the rule skips by name', () => {
    expect(skippedPrefixes.length).toBeGreaterThan(0);
    const rewritten = files
      .map((file) => `/${file}`)
      .filter(
        (servedPath) =>
          !servedPath.includes('.') &&
          !skippedPrefixes.some((prefix) => servedPath.startsWith(prefix)) &&
          // Host configuration, never served.
          servedPath !== '/_headers' &&
          servedPath !== '/_redirects',
      );
    expect(rewritten).toEqual(skippedByName);
  });
});

describe('what Cloudflare accepts', () => {
  test('no built file is over 25 MiB', async () => {
    const sizes = await Promise.all(
      files.map(async (file) => ({
        file,
        size: (await stat(path.join(buildDirectory, file))).size,
      })),
    );
    expect(sizes.filter(({ size }) => size > MAXIMUM_FILE_BYTES)).toEqual([]);
  });

  test('_headers holds fewer than 100 rules', async () => {
    const rules = (await read('_headers'))
      .split('\n')
      .filter((line) => line && !line.startsWith('#') && !/^\s/u.test(line));
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.length).toBeLessThan(MAXIMUM_HEADER_RULES);
  });
});
