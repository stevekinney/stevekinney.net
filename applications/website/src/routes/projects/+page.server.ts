import { projectsIndex } from '@stevekinney/utilities/index-pages';
import { getProjectIndex } from '$lib/server/content';

import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = async () => {
  return {
    title: projectsIndex.title,
    description: projectsIndex.description,
    projects: getProjectIndex(),
  };
};
