export const PLAYGROUND_URL_PREFIX = '/generated/playgrounds/';

/** Response policy is also part of document identity: changed headers need a new URL. */
export const PLAYGROUND_CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "script-src 'none'",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'self'",
  'sandbox allow-forms',
].join('; ');

/**
 * Playground files are content-hashed, but they are not sent as immutable. Cloudflare applies a
 * path's headers to its 404 as well, and a hashed URL can be missing one moment and published the
 * next: a browser that kept that 404 for a year would show a broken example for a year. Five
 * minutes bounds that to one short wait, and it should be long enough for a lesson's frames to
 * share one stylesheet request and for the next lesson to reuse it. With no lifetime at all, a
 * lesson with 22 examples was measured revalidating the same stylesheet 21 times.
 */
export const PLAYGROUND_CACHE_CONTROL = 'public, max-age=300, must-revalidate';

/**
 * Apply to every response under the playground prefix, in every environment. The stylesheet
 * carries the document policy too: the sandbox and framing rules mean nothing on CSS, and a rule
 * that lifted them by file name would also lift them from the 404 page served at that name.
 */
export const playgroundResponseHeaders = (production: boolean): Record<string, string> => ({
  'Content-Security-Policy': PLAYGROUND_CONTENT_SECURITY_POLICY,
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': production ? PLAYGROUND_CACHE_CONTROL : 'no-cache',
  // The documents are examples embedded by lessons; indexed as pages of their own they only compete.
  'X-Robots-Tag': 'noindex',
});
