import { error } from '@sveltejs/kit';
import { paginate, POSTS_PER_PAGE } from '@stevekinney/utilities/pagination';

import { markdownResponse, renderWritingIndexTwin } from '$lib/server/agent-text';
import { getPostIndex } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

// The same pages `writing/page/[page]/+page.server.ts` prerenders: page one is `/writing`.
export const entries: EntryGenerator = () => {
  const totalPages = Math.ceil(getPostIndex().length / POSTS_PER_PAGE);
  return Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) => ({
    page: String(index + 2),
  }));
};

export const GET: RequestHandler = ({ params }) => {
  const page = Number.parseInt(params.page, 10);
  if (Number.isNaN(page) || page < 2 || page > paginate(getPostIndex(), page).totalPages) {
    throw error(404, 'Page not found');
  }
  return markdownResponse(renderWritingIndexTwin(page));
};
