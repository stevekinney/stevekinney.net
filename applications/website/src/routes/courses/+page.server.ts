import { coursesIndex } from '@stevekinney/utilities/index-pages';
import { getCourseIndex } from '$lib/server/content';
import type { PageServerLoad } from './$types';

export const prerender = true;

/**
 * Loads courses from content directory and prepares data for the page.
 */
export const load: PageServerLoad = async () => {
  // Get all course README.md files and their metadata

  return {
    title: coursesIndex.title,
    description: coursesIndex.description,
    walkthroughs: getCourseIndex(),
  };
};
