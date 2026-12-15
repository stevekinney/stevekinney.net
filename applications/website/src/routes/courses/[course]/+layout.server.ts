import { error } from '@sveltejs/kit';

import { getCourseEntry } from '$lib/server/content';

import type { LayoutServerLoad } from './$types';

export const prerender = true;
export const csr = false;

export const load: LayoutServerLoad = async ({ params }) => {
  const course = getCourseEntry(params.course);
  if (!course) {
    throw error(404, 'Course not found');
  }

  return {
    course,
    contents: course.contents,
  };
};
