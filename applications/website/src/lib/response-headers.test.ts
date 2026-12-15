import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_REPORTING_ORIGIN,
  ANALYTICS_SCRIPT_ORIGIN,
  CONTENT_ASSET_ORIGIN,
  MAXIMUM_HEADER_LINE_LENGTH,
  MARKDOWN_CONTENT_TYPE,
  MAXIMUM_HEADER_RULES,
  NOINDEX,
  PLAIN_TEXT_CONTENT_TYPE,
  SITE_CONTENT_SECURITY_POLICY,
  contentNegotiationHeaders,
  extensionlessContentTypes,
  renderHeadersFile,
  resolveResponseHeaders,
  responseHeaderRules,
  siteResponseHeaders,
} from '@stevekinney/utilities/response-headers';
import { IMAGE_HOST } from '@stevekinney/utilities/image-manifest';
import { IMMUTABLE_CACHE_CONTROL } from '@stevekinney/utilities/image-variants';
import {
  PLAYGROUND_CACHE_CONTROL,
  PLAYGROUND_CONTENT_SECURITY_POLICY,
  playgroundResponseHeaders,
} from '@stevekinney/utilities/tailwind-playground-policy';

const lowercaseKeys = (headers: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

/** What the site-wide rule gives every path: the site policy and `Vary: Accept`. */
const siteWideHeaders = lowercaseKeys({ ...siteResponseHeaders, ...contentNegotiationHeaders });
/** A playground file replaces the site policy with its own and keeps `Vary: Accept`. */
const playgroundHeaders = lowercaseKeys({
  ...playgroundResponseHeaders(true),
  ...contentNegotiationHeaders,
});

const documentHash = 'a'.repeat(64);
const stylesheetHash = 'b'.repeat(64);
/** The URL pages embed, and the extensionless path `_redirects` rewrites it to. */
const playgroundDocumentPaths = [
  `/generated/playgrounds/${documentHash}.html`,
  `/generated/playgrounds/${documentHash}`,
];
const playgroundStylesheetPath = `/generated/playgrounds/${stylesheetHash}.css`;

const sitePaths = [
  '/',
  '/writing',
  '/courses/tailwind/building-a-button',
  '/a-page-that-does-not-exist',
  '/open-graph.jpg',
  '/generated/content-enhancements/content-enhancements.js',
];

describe('site response headers', () => {
  it('sends the site policy, and nothing else, with pages and unhashed assets', () => {
    for (const pathname of sitePaths) {
      expect(resolveResponseHeaders(pathname)).toEqual(siteWideHeaders);
    }
  });

  it('tells caches that a page and its twin vary by Accept', () => {
    for (const pathname of ['/', '/index.md', '/writing/agent-loops', '/writing/agent-loops.md']) {
      expect(resolveResponseHeaders(pathname).vary, pathname).toBe('Accept');
    }
  });

  it('keeps the website frame-denied while allowing it to embed same-origin playgrounds', () => {
    expect(siteResponseHeaders['X-Frame-Options']).toBe('DENY');
    expect(SITE_CONTENT_SECURITY_POLICY).toContain("frame-src 'self'");
    expect(SITE_CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });

  it('allows same-origin and published content PDFs and media', () => {
    expect(CONTENT_ASSET_ORIGIN).toBe(IMAGE_HOST);
    expect(SITE_CONTENT_SECURITY_POLICY).toContain(`object-src 'self' ${CONTENT_ASSET_ORIGIN}`);
    expect(SITE_CONTENT_SECURITY_POLICY).toContain(`media-src 'self' ${CONTENT_ASSET_ORIGIN}`);
  });

  it('allows the Cloudflare Web Analytics beacon and its reports, and nothing from Vercel', () => {
    expect(ANALYTICS_SCRIPT_ORIGIN).toBe('https://static.cloudflareinsights.com');
    expect(ANALYTICS_REPORTING_ORIGIN).toBe('https://cloudflareinsights.com');
    expect(SITE_CONTENT_SECURITY_POLICY).toContain(
      `script-src 'self' 'unsafe-inline' ${ANALYTICS_SCRIPT_ORIGIN};`,
    );
    expect(SITE_CONTENT_SECURITY_POLICY).toContain(
      `connect-src 'self' ${ANALYTICS_REPORTING_ORIGIN};`,
    );
    expect(SITE_CONTENT_SECURITY_POLICY).not.toContain('vercel');
  });

  it('never lets a browser reuse HTML without revalidating', () => {
    for (const pathname of ['/', '/writing', '/courses/tailwind/building-a-button', '/404']) {
      expect(resolveResponseHeaders(pathname)).not.toHaveProperty('cache-control');
    }
  });

  it('caches fingerprinted application assets immutably', () => {
    for (const pathname of [
      '/_app/immutable/entry/start.abc123.js',
      '/_app/immutable/assets/0.abc123.css',
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual({
        ...siteWideHeaders,
        'cache-control': IMMUTABLE_CACHE_CONTROL,
      });
    }
    expect(resolveResponseHeaders('/_app/version.json')).not.toHaveProperty('cache-control');
  });

  it('names a Content-Type for every extensionless file', () => {
    expect(resolveResponseHeaders('/writing/rss')['content-type']).toBe(
      'application/atom+xml; charset=utf-8',
    );
    for (const [pathname, contentType] of Object.entries(extensionlessContentTypes)) {
      expect(resolveResponseHeaders(pathname)).toEqual({
        ...siteWideHeaders,
        'content-type': contentType,
      });
    }
  });

  it('declares UTF-8 for plain text at any depth, and leaves other types to their extension', () => {
    for (const pathname of [
      '/robots.txt',
      '/.well-known/security.txt',
      '/writing/agent-loops/llms.txt',
      '/courses/tailwind/building-a-button/llms.txt',
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual({
        ...siteWideHeaders,
        'content-type': PLAIN_TEXT_CONTENT_TYPE,
      });
    }
    for (const pathname of ['/', '/sitemap.xml', '/manifest.json', '/writing/txt']) {
      expect(resolveResponseHeaders(pathname)).not.toHaveProperty('content-type');
    }
  });
});

describe('Markdown twins and llms.txt files', () => {
  const canonical = (pathname: string): string => resolveResponseHeaders(pathname).link ?? '';

  it('types a twin as Markdown and points its canonical Link at the HTML page', () => {
    for (const [twin, page] of [
      ['/writing/agent-loops.md', '/writing/agent-loops'],
      ['/courses/tailwind/building-a-button.md', '/courses/tailwind/building-a-button'],
      ['/courses/tailwind.md', '/courses/tailwind'],
      ['/writing/page/2.md', '/writing/page/2'],
      ['/privacy.md', '/privacy'],
    ]) {
      const headers = resolveResponseHeaders(twin);
      expect(headers['content-type'], twin).toBe(MARKDOWN_CONTENT_TYPE);
      expect(headers.link, twin).toBe(`<https://stevekinney.com${page}>; rel="canonical"`);
      expect(headers['x-robots-tag'], twin).toBeUndefined();
      expect(headers['content-security-policy'], twin).toBeTruthy();
    }
  });

  it('gives /index.md exactly one canonical, pointing at the home page', () => {
    expect(canonical('/index.md')).toBe('<https://stevekinney.com/>; rel="canonical"');
    expect(canonical('/index.md')).not.toContain(',');
    expect(resolveResponseHeaders('/index.md')['content-type']).toBe(MARKDOWN_CONTENT_TYPE);
  });

  it('renders the home page detach after the splat rule that would add a second canonical', () => {
    const file = renderHeadersFile();
    expect(file).toContain('/*.md\n  Content-Type');
    expect(file).toContain(
      '/index.md\n  ! Link\n  Link: <https://stevekinney.com/>; rel="canonical"',
    );
    expect(file.indexOf('/*.md')).toBeLessThan(file.indexOf('/index.md'));
  });

  it('keeps every llms.txt and llms-full.txt file out of search and in UTF-8 plain text', () => {
    for (const pathname of [
      '/llms.txt',
      '/llms-full.txt',
      '/courses/tailwind/llms.txt',
      '/courses/tailwind/llms-full.txt',
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual({
        ...siteWideHeaders,
        'content-type': PLAIN_TEXT_CONTENT_TYPE,
        'x-robots-tag': NOINDEX,
      });
    }
  });

  it('does not noindex pages or twins', () => {
    for (const pathname of [...sitePaths, '/writing/agent-loops.md', '/robots.txt']) {
      expect(resolveResponseHeaders(pathname)['x-robots-tag'], pathname).toBeUndefined();
    }
  });
});

describe('playground response headers', () => {
  it('sends playground documents the shared playground policy and only that', () => {
    for (const pathname of playgroundDocumentPaths) {
      const headers = resolveResponseHeaders(pathname);

      expect(headers).toEqual(playgroundHeaders);
      expect(headers['content-security-policy']).toBe(PLAYGROUND_CONTENT_SECURITY_POLICY);
      expect(headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(headers['cache-control']).toBe(PLAYGROUND_CACHE_CONTROL);
    }
  });

  it('keeps playground documents out of search', () => {
    for (const pathname of [...playgroundDocumentPaths, playgroundStylesheetPath]) {
      expect(resolveResponseHeaders(pathname)['x-robots-tag']).toBe(NOINDEX);
    }
  });

  it('does not let a playground document inherit the site-wide policy', () => {
    for (const pathname of playgroundDocumentPaths) {
      const headers = resolveResponseHeaders(pathname);

      expect(headers['content-security-policy']).not.toContain(SITE_CONTENT_SECURITY_POLICY);
      expect(headers['content-security-policy']).not.toContain("frame-ancestors 'none'");
      expect(headers['x-frame-options']).not.toContain('DENY');
    }
  });

  // The host sends a path's headers with its 404 too, and that 404 is the whole application. A
  // rule lifting the document policy from `*.css` would serve the application unsandboxed and
  // frameable at every missing stylesheet URL.
  it('sends playground stylesheets the same policy as the documents', () => {
    expect(resolveResponseHeaders(playgroundStylesheetPath)).toEqual(playgroundHeaders);
  });

  // A hashed URL that is a 404 now can be published by the next deployment, so a browser may
  // keep a playground response for minutes, never for the year an immutable asset gets.
  it('lets a browser keep a playground response only briefly', () => {
    expect(PLAYGROUND_CACHE_CONTROL).toBe('public, max-age=300, must-revalidate');
    expect(PLAYGROUND_CACHE_CONTROL).not.toContain('immutable');
    for (const pathname of [
      ...playgroundDocumentPaths,
      playgroundStylesheetPath,
      '/generated/playgrounds/missing.css',
      '/generated/playgrounds/missing.html',
      '/generated/playgrounds/manifest.json',
    ]) {
      expect(resolveResponseHeaders(pathname)['cache-control']).toBe(PLAYGROUND_CACHE_CONTROL);
    }
  });

  it('keeps the playground policy to files directly inside the playground directory', () => {
    for (const pathname of [
      '/generated/playgrounds',
      '/generated/playgrounds/',
      `/generated/playgrounds/nested/${documentHash}.html`,
      `/generated/playgrounds/${documentHash}.html/extra`,
      `/generated/playgroundsx/${documentHash}.html`,
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual(siteWideHeaders);
    }
  });

  // `_headers` has no way to say "64 hex characters", so the rule is wider than the files.
  it('fails closed to the sandbox policy for any other name in the playground directory', () => {
    for (const pathname of [
      '/generated/playgrounds/other.html',
      '/generated/playgrounds/other.css',
      '/generated/playgrounds/manifest.json',
      `/generated/playgrounds/${documentHash}xhtml`,
    ]) {
      expect(resolveResponseHeaders(pathname)['content-security-policy']).toBe(
        PLAYGROUND_CONTENT_SECURITY_POLICY,
      );
    }
  });
});

// Any path can answer with the 404 page, which is the application itself.
describe('every response', () => {
  it('carries a content security policy and a framing policy', () => {
    for (const pathname of [
      ...sitePaths,
      ...playgroundDocumentPaths,
      playgroundStylesheetPath,
      '/generated/playgrounds/missing.css',
      '/generated/playgrounds/missing.html',
      '/generated/playgrounds/nested/missing.css',
      '/_app/immutable/chunks/missing.js',
      '/_app/immutable/assets/missing.css',
      '/llms.txt',
      ...Object.keys(extensionlessContentTypes),
    ]) {
      const headers = resolveResponseHeaders(pathname);

      expect(headers['content-security-policy'], pathname).toBeTruthy();
      expect(headers['x-frame-options'], pathname).toMatch(/^(DENY|SAMEORIGIN)$/);
    }
  });
});

describe('merged header rules', () => {
  it('applies exactly one value of each header to every response', () => {
    const single = new Set([
      ...Object.values(siteResponseHeaders),
      ...Object.values(contentNegotiationHeaders),
      ...Object.values(playgroundResponseHeaders(true)),
      ...Object.values(extensionlessContentTypes),
      IMMUTABLE_CACHE_CONTROL,
    ]);

    for (const pathname of [
      ...sitePaths,
      ...playgroundDocumentPaths,
      playgroundStylesheetPath,
      '/_app/immutable/entry/start.abc123.js',
      ...Object.keys(extensionlessContentTypes),
    ]) {
      for (const value of Object.values(resolveResponseHeaders(pathname))) {
        expect(single).toContain(value);
      }
    }
  });

  it('joins a header that two matching rules set without detaching', () => {
    expect(
      resolveResponseHeaders('/a', [
        { pattern: '/*', set: { 'X-Frame-Options': 'DENY' } },
        { pattern: '/:name', set: { 'X-Frame-Options': 'SAMEORIGIN' } },
      ]),
    ).toEqual({ 'x-frame-options': 'DENY, SAMEORIGIN' });
  });
});

describe('rendered _headers file', () => {
  const file = renderHeadersFile();
  const lines = file.trimEnd().split('\n');

  it('holds fewer than 100 rules, the most Cloudflare accepts', () => {
    expect(lines.filter((line) => line.startsWith('/')).length).toBeLessThan(MAXIMUM_HEADER_RULES);
  });

  it('stays within the limits Cloudflare enforces', () => {
    expect(responseHeaderRules.length).toBeLessThanOrEqual(MAXIMUM_HEADER_RULES);
    expect(lines.filter((line) => line.startsWith('/')).length).toBe(responseHeaderRules.length);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(
      MAXIMUM_HEADER_LINE_LENGTH,
    );
  });

  it('refuses to render a file past either limit', () => {
    expect(() =>
      renderHeadersFile(
        Array.from({ length: MAXIMUM_HEADER_RULES + 1 }, (_, index) => ({
          pattern: `/${index}`,
          set: { 'X-Test': 'value' },
        })),
      ),
    ).toThrow(`${MAXIMUM_HEADER_RULES} rules`);
    expect(() =>
      renderHeadersFile([
        { pattern: '/*', set: { 'X-Test': 'a'.repeat(MAXIMUM_HEADER_LINE_LENGTH) } },
      ]),
    ).toThrow(`${MAXIMUM_HEADER_LINE_LENGTH} characters`);
  });

  it('puts each narrower rule after the site-wide one and detaches before setting again', () => {
    expect(lines[1]).toBe('/*');
    expect(file).toContain(
      [
        '/generated/playgrounds/:file',
        '  ! X-Frame-Options',
        '  ! X-Content-Type-Options',
        '  ! Referrer-Policy',
        '  ! Content-Security-Policy',
        `  Content-Security-Policy: ${PLAYGROUND_CONTENT_SECURITY_POLICY}`,
        '  X-Frame-Options: SAMEORIGIN',
      ].join('\n'),
    );
  });

  // A detach applies to the 404 page at a matching path as well, so a header may only be dropped
  // by the rule that sets it again.
  it('never detaches a security header without setting it again', () => {
    for (const rule of responseHeaderRules) {
      for (const name of rule.detach ?? []) {
        expect(Object.keys(rule.set ?? {}), `${rule.pattern} drops ${name}`).toContain(name);
      }
    }
    expect(file).not.toContain('/generated/playgrounds/:file.css');
  });
});
