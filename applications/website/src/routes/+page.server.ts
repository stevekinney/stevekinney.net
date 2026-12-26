import { getFeaturedExperiments, getFeaturedProjects } from '$lib/server/featured';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
  projects: getFeaturedProjects().map(({ path, name, description }) => ({
    href: path,
    title: name,
    description,
  })),
  experiments: getFeaturedExperiments().map(
    ({ path, title, description, formattedDescription }) => ({
      href: path,
      title,
      description: formattedDescription ?? description,
    }),
  ),
});
