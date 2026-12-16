import type { GeneratedContent } from '@stevekinney/utilities/content-types';
import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';

export type SitemapEntry = { path: string; lastModified: Date };

/** The pages that list other pages. Each takes the newest date among the pages it lists. */
const INDEX_PAGES = ['/', '/writing', '/courses', '/projects', '/experiments'] as const;

const parseDate = (value: string | undefined): Date | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const newest = (dates: Array<Date | null>, label: string): Date => {
  let latest: Date | null = null;
  for (const date of dates) if (date && (!latest || date > latest)) latest = date;
  if (!latest) throw new Error(`The sitemap has no date to give ${label}.`);
  return latest;
};

/**
 * Every page's last modification, taken from the content build and nothing else: Markdown dates
 * come from Git history, pages that live in a route folder from the last commit that touched
 * them, and an index page from the newest page it lists. No file modification time and no clock
 * is read, so two builds of the same commit write the same sitemap.
 *
 * `staticPaths` are the route paths of every prerendered page that is not generated from content.
 * A page the content build has not dated, and that is not an index, fails the build rather than
 * going out with a made-up date.
 */
export const buildSitemapEntries = (
  content: Pick<GeneratedContent, 'routes' | 'pageDates'>,
  staticPaths: readonly string[],
): SitemapEntry[] => {
  const entries = new Map<string, Date>();
  const routes = Object.values(content.routes);
  const pageDates = content.pageDates ?? {};

  for (const route of routes) {
    const date = parseDate(route.modified) ?? parseDate('date' in route ? route.date : undefined);
    if (!date) throw new Error(`The content build gave ${route.path} no date.`);
    entries.set(route.path, date);
  }

  const datesUnder = (prefix: string, types: readonly string[]): Date[] =>
    routes
      .filter((route) => route.path.startsWith(prefix) && types.includes(route.contentType))
      .map((route) => entries.get(route.path) as Date);
  const experimentDates = Object.entries(pageDates)
    .filter(([pagePath]) => pagePath.startsWith('/experiments/'))
    .map(([, date]) => parseDate(date));

  for (const staticPath of staticPaths) {
    if (entries.has(staticPath) || (INDEX_PAGES as readonly string[]).includes(staticPath))
      continue;
    const date = parseDate(pageDates[staticPath]);
    if (!date) throw new Error(`The content build gave ${staticPath} no date.`);
    entries.set(staticPath, date);
  }

  const indexDates: Record<(typeof INDEX_PAGES)[number], Date> = {
    '/writing': newest(datesUnder('/writing/', ['writing']), '/writing'),
    '/courses': newest(datesUnder('/courses/', ['course', 'lesson']), '/courses'),
    '/projects': newest(datesUnder('/projects/', ['project']), '/projects'),
    '/experiments': newest(experimentDates, '/experiments'),
    '/': new Date(0),
  };
  indexDates['/'] = newest([...entries.values(), ...Object.values(indexDates)], '/');
  for (const indexPath of INDEX_PAGES)
    if (staticPaths.includes(indexPath)) entries.set(indexPath, indexDates[indexPath]);

  return [...entries]
    .map(([entryPath, lastModified]) => ({ path: entryPath, lastModified }))
    .sort((left, right) => compareByCodeUnit(left.path, right.path));
};

const escapeXml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** A sitemap with each value on its own line and no padding inside any element. */
export const renderSitemap = (origin: string, entries: readonly SitemapEntry[]): string => {
  const urls = entries.map(
    ({ path: entryPath, lastModified }) =>
      `  <url>\n    <loc>${escapeXml(`${origin}${entryPath === '/' ? '/' : entryPath}`)}</loc>\n    <lastmod>${lastModified.toISOString()}</lastmod>\n  </url>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
};
