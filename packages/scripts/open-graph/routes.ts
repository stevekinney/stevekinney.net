import path from 'node:path';
import { pathToFileURL } from 'node:url';

import fg from 'fast-glob';

import type { ContentRoute, GeneratedContent } from '@stevekinney/utilities/content-types';
import type { OpenGraphPageInput } from '@stevekinney/utilities/open-graph-hash';

import {
  coursesIndex,
  experimentsIndex,
  getWritingPageTitle,
  privacyIndex,
  projectsIndex,
  termsIndex,
  writingIndex,
} from '@stevekinney/utilities/index-pages';
import metadata from '@stevekinney/utilities/metadata';
import { POSTS_PER_PAGE } from '@stevekinney/utilities/pagination';

import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';

export type OpenGraphRoute = OpenGraphPageInput & {
  /** The page's path, such as `/writing/setup-python`; never a trailing slash. */
  path: string;
};

type ExperimentModule = {
  experiment: { title: string; description: string };
};

/**
 * The title and description a content page passes to `<SEO>`. These have to
 * match the page exactly, because `<SEO>` rebuilds the image's hash from its own
 * props to form the `?v=` value.
 */
const toContentInput = (route: ContentRoute): OpenGraphPageInput => {
  if (route.contentType === 'lesson') {
    return { title: `${route.title} | ${route.courseTitle}`, description: route.description };
  }

  if (route.contentType === 'project') {
    return { title: route.name, description: route.description };
  }

  return { title: route.title, description: route.description };
};

/**
 * Every experiment describes itself in an `experiment.ts` beside its page. The
 * website discovers them with `import.meta.glob`; this is the same convention
 * read from disk.
 */
const collectExperimentRoutes = async (websiteRoot: string): Promise<OpenGraphRoute[]> => {
  const files = await fg('src/routes/experiments/*/experiment.ts', {
    cwd: websiteRoot,
    absolute: true,
  });

  return Promise.all(
    files.sort().map(async (file) => {
      const { experiment } = (await import(pathToFileURL(file).href)) as ExperimentModule;
      const slug = path.basename(path.dirname(file));

      return {
        path: `/experiments/${slug}`,
        title: experiment.title,
        description: experiment.description,
      };
    }),
  );
};

const collectWritingPageRoutes = (postCount: number): OpenGraphRoute[] => {
  const totalPages = Math.ceil(postCount / POSTS_PER_PAGE);
  const routes: OpenGraphRoute[] = [];

  for (let page = 2; page <= totalPages; page += 1) {
    routes.push({
      path: `/writing/page/${page}`,
      title: getWritingPageTitle(page),
      description: writingIndex.description,
    });
  }

  return routes;
};

/** Every page that renders `<SEO>`, with the title and description it passes. */
export const collectOpenGraphRoutes = async (
  content: Pick<GeneratedContent, 'routes' | 'siteIndex'>,
  websiteRoot: string,
): Promise<OpenGraphRoute[]> => {
  const routes: OpenGraphRoute[] = [
    { path: '/', title: metadata.title, description: metadata.description },
    { path: '/writing', ...writingIndex },
    { path: '/courses', ...coursesIndex },
    { path: '/projects', ...projectsIndex },
    { path: '/experiments', ...experimentsIndex },
    { path: '/privacy', ...privacyIndex },
    { path: '/terms', ...termsIndex },
    ...collectWritingPageRoutes(content.siteIndex.posts.length),
    ...(await collectExperimentRoutes(websiteRoot)),
    ...Object.values(content.routes).map((route) => ({
      path: route.path,
      ...toContentInput(route),
    })),
  ];

  const seen = new Set<string>();
  for (const route of routes) {
    if (seen.has(route.path)) {
      throw new Error(`Two pages claim the Open Graph image for '${route.path}'.`);
    }
    seen.add(route.path);
  }

  return routes.sort((left, right) => compareByCodeUnit(left.path, right.path));
};
