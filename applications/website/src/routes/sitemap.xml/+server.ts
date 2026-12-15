import { getGeneratedContent } from '$lib/server/content';
import { buildSitemapEntries, renderSitemap } from '$lib/server/sitemap';
import metadata from '@stevekinney/utilities/metadata';

export const prerender = true;

const dynamicRoute = /\[[\w.]+\]/;

/** The route path of every page under `src/routes` that is not generated from content. */
const staticPagePaths = (): string[] =>
  Object.keys(import.meta.glob('/src/routes/**/+page.{md,svelte}'))
    .filter((filePath) => !dynamicRoute.test(filePath))
    .map((filePath) => filePath.replace('/src/routes', '').replace(/\/\+page\.(?:md|svelte)$/, ''))
    .map((routePath) => routePath || '/');

export const GET = () => {
  const entries = buildSitemapEntries(getGeneratedContent(), staticPagePaths());
  const xml = renderSitemap(metadata.url, entries);
  const mostRecent = entries.reduce(
    (latest, entry) => (entry.lastModified > latest ? entry.lastModified : latest),
    new Date(0),
  );

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml',
      'Content-Length': Buffer.byteLength(xml).toString(),
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
      'Last-Modified': mostRecent.toUTCString(),
      'X-Robots-Tag': 'all',
      ETag: `W/"${mostRecent.getTime()}"`,
    },
  });
};
