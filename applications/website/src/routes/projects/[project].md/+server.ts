import { error } from '@sveltejs/kit';

import { markdownResponse, renderProjectTwin } from '$lib/server/agent-text';
import { getGeneratedContent, getProjectEntry } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
  getGeneratedContent().projects.map(({ slug }) => ({ project: slug }));

export const GET: RequestHandler = async ({ params }) => {
  if (!getProjectEntry(params.project)) throw error(404, 'Content not found');
  return markdownResponse(await renderProjectTwin(params.project));
};
