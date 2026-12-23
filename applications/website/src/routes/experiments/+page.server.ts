import { experiments, experimentsIndex } from '$lib/experiments/registry';

import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => ({
  title: experimentsIndex.title,
  description: experimentsIndex.description,
  experiments: experiments.map(({ path, title, description, formattedDescription }) => ({
    href: path,
    title,
    description: formattedDescription ?? description,
  })),
});
