import { experiments } from '$lib/experiments/registry';
import { getProjectIndex } from '$lib/server/content';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
  projects: getProjectIndex().map(({ path, name, description }) => ({
    href: path,
    title: name,
    description,
  })),
  experiments: experiments.map(({ path, title, description, formattedDescription }) => ({
    href: path,
    title,
    description: formattedDescription ?? description,
  })),
});
