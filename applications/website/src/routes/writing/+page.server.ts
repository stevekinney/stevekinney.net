import { writingIndex } from '@stevekinney/utilities/index-pages';
import { getPostIndex } from '$lib/server/content';
import { paginate } from '@stevekinney/utilities/pagination';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = async () => {
  const allPosts = getPostIndex();
  const { items: posts, currentPage, totalPages } = paginate(allPosts, 1);

  return {
    title: writingIndex.title,
    description: writingIndex.description,
    posts,
    currentPage,
    totalPages,
  };
};
