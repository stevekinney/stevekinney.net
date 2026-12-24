import { listPageHeadings } from '@stevekinney/markdown/page-headings';
import { error } from '@sveltejs/kit';

import type { RepositoryPath } from '$lib/repository-path';
import { getPrerenderEntries, getCourseRoute } from '$lib/server/content';
import { renderCourseDocument } from '$lib/server/content-documents';

import type { PageServerLoad } from './$types';

export const prerender = true;
export const csr = false;

export const load: PageServerLoad = async ({ params }) => {
  const course = getCourseRoute(params.course);
  if (!course) {
    throw error(404, 'Course not found');
  }

  const contentHtml = await renderCourseDocument(course.sourcePath);

  return {
    title: course.title,
    description: course.description,
    date: course.date,
    modified: course.modified,
    sourcePath: course.sourcePath as RepositoryPath,
    headings: listPageHeadings(contentHtml),
    contentHtml,
  };
};

export function entries() {
  return getPrerenderEntries().courses;
}
