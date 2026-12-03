import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_REPORTING_ORIGIN,
  ANALYTICS_SCRIPT_ORIGIN,
  CONTENT_ASSET_ORIGIN,
  IMMUTABLE_CACHE_CONTROL,
  MAXIMUM_HEADER_LINE_LENGTH,
  MAXIMUM_HEADER_RULES,
  PLAIN_TEXT_CONTENT_TYPE,
  SITE_CONTENT_SECURITY_POLICY,
  extensionlessContentTypes,
  renderHeadersFile,
  resolveResponseHeaders,
  responseHeaderRules,
  siteResponseHeaders,
} from '@stevekinney/utilities/response-headers';
import { IMAGE_HOST } from '@stevekinney/utilities/image-manifest';
import {
  PLAYGROUND_CONTENT_SECURITY_POLICY,
  playgroundResponseHeaders,
} from '@stevekinney/utilities/tailwind-playground-policy';

const lowercaseKeys = (headers: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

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
      expect(resolveResponseHeaders(pathname)).toEqual(lowercaseKeys(siteResponseHeaders));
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
        ...lowercaseKeys(siteResponseHeaders),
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
        ...lowercaseKeys(siteResponseHeaders),
        'content-type': contentType,
      });
    }
  });

  it('declares UTF-8 for plain text at any depth, and leaves other types to their extension', () => {
    for (const pathname of [
      '/llms.txt',
      '/llms-full.txt',
      '/robots.txt',
      '/.well-known/security.txt',
      '/writing/agent-loops/llms.txt',
      '/courses/tailwind/building-a-button/llms.txt',
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual({
        ...lowercaseKeys(siteResponseHeaders),
        'content-type': PLAIN_TEXT_CONTENT_TYPE,
      });
    }
    for (const pathname of ['/', '/sitemap.xml', '/manifest.json', '/writing/txt']) {
      expect(resolveResponseHeaders(pathname)).not.toHaveProperty('content-type');
    }
  });
});

describe('playground response headers', () => {
  it('sends playground documents the shared playground policy and only that', () => {
    for (const pathname of playgroundDocumentPaths) {
      const headers = resolveResponseHeaders(pathname);

      expect(headers).toEqual(lowercaseKeys(playgroundResponseHeaders(true)));
      expect(headers['content-security-policy']).toBe(PLAYGROUND_CONTENT_SECURITY_POLICY);
      expect(headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(headers['cache-control']).toBe(IMMUTABLE_CACHE_CONTROL);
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

  it('does not put document sandbox policy on playground CSS assets', () => {
    expect(resolveResponseHeaders(playgroundStylesheetPath)).toEqual({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'cache-control': IMMUTABLE_CACHE_CONTROL,
    });
  });

  it('keeps the playground policy to files directly inside the playground directory', () => {
    for (const pathname of [
      '/generated/playgrounds',
      '/generated/playgrounds/',
      `/generated/playgrounds/nested/${documentHash}.html`,
      `/generated/playgrounds/${documentHash}.html/extra`,
      `/generated/playgroundsx/${documentHash}.html`,
    ]) {
      expect(resolveResponseHeaders(pathname)).toEqual(lowercaseKeys(siteResponseHeaders));
    }
  });

  // `_headers` has no way to say "64 hex characters", so the rule is wider than the files.
  it('fails closed to the sandbox policy for any other name in the playground directory', () => {
    for (const pathname of [
      '/generated/playgrounds/other.html',
      `/generated/playgrounds/${documentHash}xhtml`,
    ]) {
      expect(resolveResponseHeaders(pathname)['content-security-policy']).toBe(
        PLAYGROUND_CONTENT_SECURITY_POLICY,
      );
    }
  });
});

describe('merged header rules', () => {
  it('applies exactly one value of each header to every response', () => {
    const single = new Set([
      ...Object.values(siteResponseHeaders),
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
    expect(file).toContain(
      [
        '/generated/playgrounds/:file.css',
        '  ! Content-Security-Policy',
        '  ! X-Frame-Options',
      ].join('\n'),
    );
  });
});
