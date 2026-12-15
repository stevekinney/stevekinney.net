import { error } from '@sveltejs/kit';

import { markdownResponse, renderCourseTwin } from '$lib/server/agent-text';
import { getCourseEntry, getGeneratedContent } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
  getGeneratedContent().courses.map(({ slug }) => ({ course: slug }));

export const GET: RequestHandler = async ({ params }) => {
  if (!getCourseEntry(params.course)) throw error(404, 'Content not found');
  return markdownResponse(await renderCourseTwin(params.course));
};
