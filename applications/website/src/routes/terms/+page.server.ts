import { termsIndex } from '@stevekinney/utilities/index-pages';

import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => ({
  title: termsIndex.title,
  description: termsIndex.description,
});
