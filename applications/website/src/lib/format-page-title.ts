import { title } from '@stevekinney/utilities/metadata';

export const formatPageTitle = (pageTitle: string | undefined): string => {
  if (!pageTitle) return title;
  if (pageTitle === title) return title;

  return `${pageTitle} | ${title}`;
};
