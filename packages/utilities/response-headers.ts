import { IMAGE_HOST } from './image-manifest.ts';
import { PLAYGROUND_URL_PREFIX, playgroundResponseHeaders } from './tailwind-playground-policy.ts';

/**
 * The response headers for every file the site serves, and the Cloudflare `_headers` file they
 * render to. The site is static, so this file is the only place a header can come from.
 *
 * Cloudflare matches each rule against the request path and MERGES every match in file order: a
 * header set twice is sent comma-joined, and `! Name` drops what earlier rules set. A narrower rule
 * therefore comes after the broad one and detaches before it sets a header again.
 */

/**
 * Hosts named by the site policy. Each appears once so moving a service is a one-line change; the
 * content asset host is the image host, which `image-manifest.ts` owns.
 */
export const CONTENT_ASSET_ORIGIN = IMAGE_HOST;
/** Cloudflare Web Analytics: the beacon loads from one host and reports to another. */
export const ANALYTICS_SCRIPT_ORIGIN = 'https://static.cloudflareinsights.com';
export const ANALYTICS_REPORTING_ORIGIN = 'https://cloudflareinsights.com';
export const NEWSLETTER_ORIGIN = 'https://buttondown.com';

export const SITE_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${ANALYTICS_SCRIPT_ORIGIN}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  `media-src 'self' ${CONTENT_ASSET_ORIGIN}`,
  "font-src 'self' data:",
  `connect-src 'self' ${ANALYTICS_REPORTING_ORIGIN}`,
  "frame-src 'self'",
  `form-action 'self' ${NEWSLETTER_ORIGIN}`,
  "base-uri 'self'",
  `object-src 'self' ${CONTENT_ASSET_ORIGIN}`,
  "frame-ancestors 'none'",
].join('; ');

export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export const siteResponseHeaders: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': SITE_CONTENT_SECURITY_POLICY,
};

/**
 * Cloudflare takes the Content-Type from the file extension, so a file without one is served
 * with no type at all. Every extensionless file in the build output must be listed here; the
 * generator fails the build on one that is not.
 */
export const extensionlessContentTypes: Record<string, string> = {
  '/writing/rss': 'application/atom+xml; charset=utf-8',
  '/.well-known/traffic-advice': 'application/json',
};

/**
 * Cloudflare serves `.txt` as bare `text/plain`. With no charset a browser decodes it as
 * Windows-1252, and the `llms.txt` files are UTF-8 with punctuation outside ASCII. HTML and XML
 * declare their own encoding and JSON is UTF-8 by definition, so only plain text needs the header.
 * Unlike the security headers, a Content-Type set here replaces the one the extension implies.
 */
export const PLAIN_TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8';

export type ResponseHeaderRule = {
  /** A path with at most one `*` splat, or `:name` placeholders that stop at a slash. */
  pattern: string;
  /** Headers inherited from earlier rules that this rule drops before setting its own. */
  detach?: readonly string[];
  set?: Readonly<Record<string, string>>;
};

/**
 * Cloudflare matches a rule on the path alone, never the status, so every rule here also dresses
 * the 404 page served at a matching path. That page is the whole application, so no rule may
 * leave a path without a Content-Security-Policy and a framing policy.
 *
 * `/_app/immutable/*` accepts the other half of that trade: a missing chunk answers 404 with the
 * year-long immutable lifetime. The exposure is a browser asking for a chunk in the moments a
 * deployment is still reaching every location; the alternative is revalidating every chunk on
 * every visit. Playground files keep a 404 for minutes instead (see `PLAYGROUND_CACHE_CONTROL`).
 *
 * One `:file` placeholder covers a playground stylesheet and both URLs of a playground document:
 * the `.html` URL pages embed and the extensionless path `_redirects` rewrites it to. It cannot
 * say "64 hex characters", so it also covers any other single path segment in the directory,
 * including one that is a 404.
 */
export const responseHeaderRules: readonly ResponseHeaderRule[] = [
  { pattern: '/*', set: siteResponseHeaders },
  { pattern: '/_app/immutable/*', set: { 'Cache-Control': IMMUTABLE_CACHE_CONTROL } },
  ...Object.entries(extensionlessContentTypes).map(
    ([pattern, contentType]): ResponseHeaderRule => ({
      pattern,
      set: { 'Content-Type': contentType },
    }),
  ),
  { pattern: '/*.txt', set: { 'Content-Type': PLAIN_TEXT_CONTENT_TYPE } },
  {
    pattern: `${PLAYGROUND_URL_PREFIX}:file`,
    detach: Object.keys(siteResponseHeaders),
    set: playgroundResponseHeaders(true),
  },
];

/** Cloudflare rejects a `_headers` file past either limit. */
export const MAXIMUM_HEADER_RULES = 100;
export const MAXIMUM_HEADER_LINE_LENGTH = 2000;

export const renderHeadersFile = (
  rules: readonly ResponseHeaderRule[] = responseHeaderRules,
): string => {
  if (rules.length > MAXIMUM_HEADER_RULES) {
    throw new Error(`_headers allows ${MAXIMUM_HEADER_RULES} rules; got ${rules.length}.`);
  }

  const lines = [
    '# Generated from packages/utilities/response-headers.ts. Edit the policy there.',
    ...rules.flatMap((rule) => [
      rule.pattern,
      ...(rule.detach ?? []).map((name) => `  ! ${name}`),
      ...Object.entries(rule.set ?? {}).map(([name, value]) => `  ${name}: ${value}`),
    ]),
  ];

  const longLine = lines.find((line) => line.length > MAXIMUM_HEADER_LINE_LENGTH);
  if (longLine) {
    throw new Error(
      `_headers allows ${MAXIMUM_HEADER_LINE_LENGTH} characters per line; got ${longLine.length} in '${longLine.slice(0, 60)}…'.`,
    );
  }

  return `${lines.join('\n')}\n`;
};

const escapeRegularExpression = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const patternExpression = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .split(/(\*|:[A-Za-z]\w*)/)
      .map((part) => {
        if (part === '*') return '.*';
        if (part.startsWith(':')) return '[^/]+';
        return escapeRegularExpression(part);
      })
      .join('')}$`,
  );

/**
 * The headers Cloudflare sends for a path, by its documented merge rules. Header names are
 * lowercased, as they are on the wire.
 */
export const resolveResponseHeaders = (
  pathname: string,
  rules: readonly ResponseHeaderRule[] = responseHeaderRules,
): Record<string, string> => {
  const headers = new Map<string, string>();

  for (const rule of rules) {
    if (!patternExpression(rule.pattern).test(pathname)) continue;
    for (const name of rule.detach ?? []) headers.delete(name.toLowerCase());
    for (const [name, value] of Object.entries(rule.set ?? {})) {
      const key = name.toLowerCase();
      const inherited = headers.get(key);
      headers.set(key, inherited === undefined ? value : `${inherited}, ${value}`);
    }
  }

  return Object.fromEntries(headers);
};
