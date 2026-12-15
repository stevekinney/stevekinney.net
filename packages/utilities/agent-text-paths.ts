/**
 * Where the plain-text versions of a page live. One module answers for both the generators that
 * write the files and `<SEO>`, which links them, so the two cannot disagree.
 *
 * Every page has a Markdown twin at its own path plus `.md` (the home page's is `/index.md`).
 * `llms.txt` files are indexes: one for the site and one per course. Full text lives in
 * `llms-full.txt` files, one for the site and one per course.
 */

export const SITE_INDEX_PATH = '/llms.txt';
export const SITE_FULL_TEXT_PATH = '/llms-full.txt';
export const HOME_TWIN_PATH = '/index.md';

/** The page path without a trailing slash or query, `/` for the home page. */
export const normalizePagePath = (pathname: string): string => {
  const withoutQuery = pathname.split(/[?#]/u, 1)[0] ?? '';
  if (!withoutQuery) return '/';
  const withLeadingSlash = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/u, '') || '/' : '/';
};

/** `/writing/x` becomes `/writing/x.md`; the home page becomes `/index.md`. */
export const markdownTwinPath = (pathname: string): string => {
  const normalized = normalizePagePath(pathname);
  return normalized === '/' ? HOME_TWIN_PATH : `${normalized}.md`;
};

/** The page a twin describes, or `null` when the path is not a twin. */
export const pagePathForTwin = (twinPathname: string): string | null => {
  if (twinPathname === HOME_TWIN_PATH) return '/';
  if (!twinPathname.endsWith('.md') || twinPathname.length <= 4) return null;
  return twinPathname.slice(0, -3);
};

/** The course slug when the page is a course landing page or one of its lessons. */
export const courseSlugForPage = (pathname: string): string | null => {
  const segments = normalizePagePath(pathname).split('/').filter(Boolean);
  if (segments[0] !== 'courses' || segments.length < 2 || segments.length > 3) return null;
  return segments[1] ?? null;
};

export const courseIndexPath = (courseSlug: string): string => `/courses/${courseSlug}/llms.txt`;
export const courseFullTextPath = (courseSlug: string): string =>
  `/courses/${courseSlug}/llms-full.txt`;

/**
 * The `llms.txt` that covers a page: its course's index on course and lesson pages, the site's
 * index everywhere else. This is the target of `rel="describedby"`.
 */
export const describedByPath = (pathname: string): string => {
  const courseSlug = courseSlugForPage(pathname);
  return courseSlug ? courseIndexPath(courseSlug) : SITE_INDEX_PATH;
};
