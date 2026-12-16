import { HOME_TWIN_PATH } from './agent-text-paths.ts';
import { IMAGE_HOST } from './image-manifest.ts';
import { IMMUTABLE_CACHE_CONTROL } from './image-variants.ts';
import { url as siteOrigin } from './metadata.ts';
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

export const siteResponseHeaders: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': SITE_CONTENT_SECURITY_POLICY,
};

/**
 * Sent with every response beside the site policy. The zone's rewrite rule answers an
 * extensionless request that accepts Markdown with that page's twin ("Cloudflare zone rules" in the
 * root CLAUDE.md), so a page's URL has two representations and a cache downstream of Cloudflare
 * must key on Accept. Cloudflare's own cache ignores `Vary`; the rewrite runs before it, so its
 * keys already differ by path. Playground documents keep it too, harmlessly: their rule replaces
 * only the security policy.
 */
export const contentNegotiationHeaders: Record<string, string> = { Vary: 'Accept' };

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

/**
 * Markdown twins. Cloudflare serves `.md` as a download type, so the type is named here. The
 * canonical `Link` points a search engine at the HTML page, using the splat the rule matched:
 * `/writing/x.md` becomes `https://stevekinney.com/writing/x`. The home page's twin is the one
 * path whose HTML page is not its twin's path minus `.md`, so its rule detaches the splat's
 * `Link` and sets the origin: `_headers` applies every matching rule, and `/index.md` would
 * otherwise carry two canonicals.
 */
export const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';

/** Agents find `llms.txt` files by convention, so search has no need to index them. */
export const NOINDEX = 'noindex';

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
 * `/_app/immutable/*` is the other half of that trade: here a missing chunk would answer 404 with
 * the year-long immutable lifetime, because `_headers` cannot tell a 404 from a 200. The zone's
 * "Do not cache missing immutable chunks" rule ("Cloudflare zone rules" in the root CLAUDE.md)
 * replaces that with `max-age=0, must-revalidate` on a 404, so a chunk asked for while a deployment
 * is still reaching every location is not cached as missing. Playground files keep a 404 for
 * minutes instead (see `PLAYGROUND_CACHE_CONTROL`).
 *
 * `/*.md` accepts the same trade: a request for a `.md` path that has no twin answers 404 with the
 * HTML 404 page labelled `text/markdown` and a canonical `Link` to a page that does not exist.
 * Naming only the known twin paths would need a rule per top-level directory and would drift
 * whenever a section is added, so the mislabelled 404 body is accepted; the status is still 404.
 *
 * One `:file` placeholder covers a playground stylesheet and both URLs of a playground document:
 * the `.html` URL pages embed and the extensionless path `_redirects` rewrites it to. It cannot
 * say "64 hex characters", so it also covers any other single path segment in the directory,
 * including one that is a 404.
 */
export const responseHeaderRules: readonly ResponseHeaderRule[] = [
  { pattern: '/*', set: { ...siteResponseHeaders, ...contentNegotiationHeaders } },
  { pattern: '/_app/immutable/*', set: { 'Cache-Control': IMMUTABLE_CACHE_CONTROL } },
  ...Object.entries(extensionlessContentTypes).map(
    ([pattern, contentType]): ResponseHeaderRule => ({
      pattern,
      set: { 'Content-Type': contentType },
    }),
  ),
  { pattern: '/*.txt', set: { 'Content-Type': PLAIN_TEXT_CONTENT_TYPE } },
  ...[
    '/llms.txt',
    '/llms-full.txt',
    '/courses/:course/llms.txt',
    '/courses/:course/llms-full.txt',
  ].map((pattern): ResponseHeaderRule => ({ pattern, set: { 'X-Robots-Tag': NOINDEX } })),
  {
    pattern: '/*.md',
    set: {
      'Content-Type': MARKDOWN_CONTENT_TYPE,
      Link: `<${siteOrigin}/:splat>; rel="canonical"`,
    },
  },
  {
    pattern: HOME_TWIN_PATH,
    detach: ['Link'],
    set: { Link: `<${siteOrigin}/>; rel="canonical"` },
  },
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
        if (part === '*') return '(?<splat>.*)';
        if (part.startsWith(':')) return `(?<${part.slice(1)}>[^/]+)`;
        return escapeRegularExpression(part);
      })
      .join('')}$`,
  );

/** Cloudflare lets a header value name the splat or a placeholder the path matched. */
const substitutePlaceholders = (value: string, captured: Record<string, string>): string =>
  value.replace(/:([A-Za-z]\w*)/g, (placeholder, name: string) => captured[name] ?? placeholder);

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
    const match = patternExpression(rule.pattern).exec(pathname);
    if (!match) continue;
    const captured = { ...match.groups } as Record<string, string>;
    for (const name of rule.detach ?? []) headers.delete(name.toLowerCase());
    for (const [name, rawValue] of Object.entries(rule.set ?? {})) {
      const value = substitutePlaceholders(rawValue, captured);
      const key = name.toLowerCase();
      const inherited = headers.get(key);
      headers.set(key, inherited === undefined ? value : `${inherited}, ${value}`);
    }
  }

  return Object.fromEntries(headers);
};
