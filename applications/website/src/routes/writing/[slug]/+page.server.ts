import { listPageHeadings } from '@stevekinney/markdown/page-headings';
import { error } from '@sveltejs/kit';

import type { RepositoryPath } from '$lib/repository-path';
import { getPrerenderEntries, getWritingRoute } from '$lib/server/content';
import { renderWritingDocument } from '$lib/server/content-documents';

import type { PageServerLoad } from './$types';

export const prerender = true;
export const csr = false;

export const load: PageServerLoad = async ({ params }) => {
  const route = getWritingRoute(params.slug);
  if (!route) {
    throw error(404, 'Post not found');
  }

  const contentHtml = await renderWritingDocument(route.sourcePath);

  return {
    slug: route.slug,
    sourcePath: route.sourcePath as RepositoryPath,
    meta: {
      title: route.title,
      description: route.description,
      date: route.date,
      modified: route.modified,
    },
    headings: listPageHeadings(contentHtml),
    contentHtml,
  };
};

export function entries() {
  return getPrerenderEntries().writing;
}
