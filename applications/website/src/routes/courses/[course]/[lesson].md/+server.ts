import { error } from '@sveltejs/kit';

import { markdownResponse, renderLessonTwin } from '$lib/server/agent-text';
import { getGeneratedContent, getLessonRoute } from '$lib/server/content';

import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
  getGeneratedContent().lessons.map(({ courseSlug, slug }) => ({
    course: courseSlug,
    lesson: slug,
  }));

export const GET: RequestHandler = async ({ params }) => {
  if (!getLessonRoute(params.course, params.lesson)) throw error(404, 'Content not found');
  return markdownResponse(await renderLessonTwin(params.course, params.lesson));
};
