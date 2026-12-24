import { listPageHeadings } from '@stevekinney/markdown/page-headings';
import { error } from '@sveltejs/kit';

import type { RepositoryPath } from '$lib/repository-path';
import { getCourseEntry, getLessonRoute, getPrerenderEntries } from '$lib/server/content';
import { renderLessonDocument } from '$lib/server/content-documents';

import type { PageServerLoad } from './$types';

export const prerender = true;
export const csr = false;

export const load: PageServerLoad = async ({ params }) => {
  const course = getCourseEntry(params.course);
  const lesson = getLessonRoute(params.course, params.lesson);

  if (!course || !lesson) {
    throw error(404, 'Lesson not found');
  }

  const contentHtml = await renderLessonDocument(lesson.sourcePath);

  return {
    course,
    title: lesson.title,
    description: lesson.description,
    modified: lesson.modified,
    sourcePath: lesson.sourcePath as RepositoryPath,
    headings: listPageHeadings(contentHtml),
    contentHtml,
  };
};

export function entries() {
  return getPrerenderEntries().lessons;
}
