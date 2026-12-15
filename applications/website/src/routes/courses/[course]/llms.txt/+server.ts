import { error } from '@sveltejs/kit';

import { renderCourseIndex } from '$lib/server/agent-text';
import { getCourseEntry, getGeneratedContent } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
  getGeneratedContent().courses.map(({ slug }) => ({ course: slug }));

/** An index of the course's lessons, not its text: the text is `llms-full.txt`. */
export const GET: RequestHandler = ({ params }) => {
  if (!getCourseEntry(params.course)) throw error(404, 'Content not found');
  return new Response(renderCourseIndex(params.course), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
