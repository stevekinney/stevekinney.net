import { privacyIndex } from '@stevekinney/utilities/index-pages';

import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => ({
  title: privacyIndex.title,
  description: privacyIndex.description,
});
