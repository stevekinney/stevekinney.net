import { type APIResponse, expect, test } from '@playwright/test';
import { readdir } from 'node:fs/promises';

// Only the Wrangler preview applies `_headers` and `_redirects`, so these checks live here and not
// in the build-output tests at the repository root.

const MARKDOWN = 'text/markdown; charset=utf-8';
const PLAIN = 'text/plain; charset=utf-8';

/**
 * The canonical `Link` a twin answers with. Wrangler's development proxy rewrites every URL on the
 * route's host (stevekinney.com) in a response header to its own origin, so under the preview the
 * header names the preview server. The proxy rewrites only that host, so a match still proves the
 * header named the site and this path. `src/lib/response-headers.test.ts` pins the production
 * value, scheme and host included.
 */
const canonicalLink = (response: APIResponse, pagePath: string): string =>
  `<${new URL(response.url()).origin}${pagePath}>; rel="canonical"`;

test('a post answers at its twin as UTF-8 Markdown with a canonical Link to the page', async ({
  request,
}) => {
  const response = await request.get('/writing/agent-loops.md');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe(MARKDOWN);
  expect(response.headers()['link']).toBe(canonicalLink(response, '/writing/agent-loops'));
  expect(response.headers()['x-robots-tag']).toBeUndefined();
  expect(await response.text()).toMatch(
    /^# .+\n\n> .+\n\nCanonical: https:\/\/stevekinney\.com\/writing\/agent-loops\n/,
  );
});

test('a lesson and a course answer at their twins', async ({ request }) => {
  for (const [path, canonical] of [
    ['/courses/testing/the-basics.md', '/courses/testing/the-basics'],
    ['/courses/testing.md', '/courses/testing'],
    ['/projects.md', '/projects'],
    ['/writing/page/2.md', '/writing/page/2'],
    ['/privacy.md', '/privacy'],
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['content-type'], path).toBe(MARKDOWN);
    expect(response.headers()['link'], path).toBe(canonicalLink(response, canonical));
  }
});

test('the home page twin has exactly one canonical, pointing at the home page', async ({
  request,
}) => {
  const response = await request.get('/index.md');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe(MARKDOWN);
  expect(response.headers()['link']).toBe(canonicalLink(response, '/'));
});

test('llms.txt and llms-full.txt files are plain text and ask not to be indexed', async ({
  request,
}) => {
  for (const path of [
    '/llms.txt',
    '/llms-full.txt',
    '/courses/testing/llms.txt',
    '/courses/testing/llms-full.txt',
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['content-type'], path).toBe(PLAIN);
    expect(response.headers()['x-robots-tag'], path).toBe('noindex');
  }
});

test('a Tailwind playground document asks not to be indexed', async ({ request }) => {
  const documents = (
    await readdir(new URL('../build/generated/playgrounds/', import.meta.url))
  ).filter((name) => name.endsWith('.html'));
  expect(documents.length).toBeGreaterThan(0);

  const response = await request.get(`/generated/playgrounds/${documents[0]}`);
  expect(response.status()).toBe(200);
  expect(response.headers()['x-robots-tag']).toBe('noindex');
});

test('the old per-page llms.txt addresses redirect to the twins', async ({ request }) => {
  for (const [from, to] of [
    ['/writing/agent-loops/llms.txt', '/writing/agent-loops.md'],
    ['/courses/testing/the-basics/llms.txt', '/courses/testing/the-basics.md'],
    ['/projects/weft/llms.txt', '/projects/weft.md'],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(301);
    expect(
      new URL(response.headers()['location'] ?? '', 'https://stevekinney.com').pathname,
      from,
    ).toBe(to);
  }
});

test('an old address asked for as Markdown redirects to Markdown where the page has it', async ({
  request,
}) => {
  for (const [from, to] of [
    ['/experiments/review-capacity.md', '/experiments.md'],
    ['/experiments/usable-evidence-budget.md', '/experiments/compact-or-clear.md'],
    ['/courses/ai-development-setup.md', '/courses/agentic-engineering-playbook.md'],
    ['/rss.md', '/writing/rss'],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(301);
    expect(
      new URL(response.headers()['location'] ?? '', 'https://stevekinney.com').pathname,
      from,
    ).toBe(to);
  }
});

test('a missing twin still answers 404', async ({ request }) => {
  const response = await request.get('/writing/this-twin-does-not-exist.md');
  expect(response.status()).toBe(404);
});
