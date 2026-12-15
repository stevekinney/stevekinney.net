import { error } from '@sveltejs/kit';

import { markdownResponse, renderWritingTwin } from '$lib/server/agent-text';
import { getGeneratedContent, getWritingEntry } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
  getGeneratedContent().writing.map(({ slug }) => ({ slug }));

export const GET: RequestHandler = async ({ params }) => {
  if (!getWritingEntry(params.slug)) throw error(404, 'Content not found');
  return markdownResponse(await renderWritingTwin(params.slug));
};
