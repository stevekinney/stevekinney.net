const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const URL_ATTRIBUTES = ['href', 'src', 'poster', 'cite', 'data'] as const;
const ATTRIBUTE = new RegExp(`(\\s(?:${URL_ATTRIBUTES.join('|')}))="([^"]*)"`, 'gi');
const SRCSET = /(\ssrcset)="([^"]*)"/gi;

const decodeAttribute = (value: string): string =>
  value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
const encodeAttribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const resolve = (value: string, pageUrl: string): string => {
  const decoded = decodeAttribute(value.trim());
  if (decoded === '' || (ABSOLUTE.test(decoded) && !decoded.startsWith('//'))) return value;
  return encodeAttribute(new URL(decoded, pageUrl).href);
};

/**
 * Makes rendered page HTML safe to read somewhere other than the page: every address it links to
 * resolves against the page's own URL, and script, style and comment nodes, which a feed reader
 * has no use for, are dropped. Only attribute values change; text, including code samples that
 * show a `src="/..."`, is entity-encoded and never matches.
 */
export const absoluteHtml = (html: string, pageUrl: string): string =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(
      ATTRIBUTE,
      (_match, name: string, value: string) => `${name}="${resolve(value, pageUrl)}"`,
    )
    .replace(SRCSET, (_match, name: string, value: string) => {
      const candidates = value.split(/,\s+/).map((candidate) => {
        const [address = '', ...descriptor] = candidate.trim().split(/\s+/);
        return [resolve(address, pageUrl), ...descriptor].join(' ');
      });
      return `${name}="${candidates.join(', ')}"`;
    });
