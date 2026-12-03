import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { toDateString } from '@stevekinney/utilities/frontmatter';
import { normalizeRoutePath } from '@stevekinney/utilities/routes';
import type {
  ContentRoute,
  CourseContentsData,
  ProjectIndexEntry,
  WritingIndexEntry,
} from '@stevekinney/utilities/content-types';
import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';

import {
  coursesRoot,
  projectsRoot,
  repositoryRoot,
  resolveRepositoryPath,
  websiteRoutesRoot,
  websiteStaticRoot,
  writingRoot,
} from '../content-paths.ts';

import {
  courseReservedSlugs,
  projectReservedSlugs,
  staticRoutes,
  writingReservedSlugs,
} from './constants.ts';
import { fileExists, isExternalUrl, stripQueryAndHash } from './markdown.ts';
import type { ContentValidationIssue, CourseRecord, MarkdownReferenceNode } from './types.ts';

export const safeDateString = (
  file: string,
  value: unknown,
  field: 'date' | 'modified',
  issues: ContentValidationIssue[],
): string => {
  const date = toDateString(value);
  if (!date) {
    issues.push({
      file,
      message: `Missing or invalid '${field}' frontmatter.`,
    });

    return '';
  }

  return date;
};

export const requiredString = (
  file: string,
  value: unknown,
  field: 'title' | 'name' | 'description' | 'githubUrl',
  issues: ContentValidationIssue[],
): string => {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }

  issues.push({
    file,
    message: `Missing required '${field}' frontmatter.`,
  });

  return '';
};

export const optionalString = (
  file: string,
  value: unknown,
  field: 'productionUrl' | 'writingPath' | 'youtubeUrl',
  issues: ContentValidationIssue[],
): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }

  issues.push({
    file,
    message: `Invalid '${field}' frontmatter.`,
  });

  return undefined;
};

export const optionalStringArray = (
  file: string,
  value: unknown,
  field: 'npmPackages',
  issues: ContentValidationIssue[],
): string[] | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value) && value.length === 0) {
    return undefined;
  }

  if (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    return value.map((item) => item.trim());
  }

  issues.push({
    file,
    message: `Invalid '${field}' frontmatter.`,
  });

  return undefined;
};

const isUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

export const validateUrlFrontmatter = (
  file: string,
  value: string | undefined,
  field: 'githubUrl' | 'productionUrl' | 'youtubeUrl',
  issues: ContentValidationIssue[],
): void => {
  if (!value) return;

  if (!isUrl(value)) {
    issues.push({
      file,
      message: `Invalid URL in '${field}' frontmatter.`,
    });
  }
};

const validateHeadingAnchor = (
  file: string,
  urlPath: string,
  headingAnchors: Set<string>,
  issues: ContentValidationIssue[],
  line?: number,
): void => {
  const anchor = urlPath.slice(1);
  if (!anchor) return;

  if (!headingAnchors.has(anchor)) {
    issues.push({
      file,
      message: `Unknown heading anchor '${urlPath}'.`,
      line,
    });
  }
};

/**
 * Experiments are ordinary SvelteKit routes rather than content, so a link to one is
 * valid when its route folder has a page.
 */
export const isExperimentRoute = (
  routePath: string,
  routesRoot: string = websiteRoutesRoot,
): boolean => {
  const match = /^\/experiments(?:\/([a-z0-9-]+))?$/.exec(routePath);
  if (!match) return false;

  return existsSync(path.join(routesRoot, 'experiments', match[1] ?? '', '+page.svelte'));
};

const validateRootLink = (
  file: string,
  urlPath: string,
  routePaths: Set<string>,
  courseDirectories: Set<string>,
  issues: ContentValidationIssue[],
  line?: number,
): void => {
  const normalized = normalizeRoutePath(urlPath);

  if (staticRoutes.has(normalized)) return;
  if (normalized.startsWith('/_app/')) return;
  if (normalized.startsWith('/open-graph')) return;
  if (normalized.startsWith('/llms')) return;

  if (routePaths.has(normalized)) return;
  if (isExperimentRoute(normalized)) return;

  if (normalized.startsWith('/writing/')) {
    issues.push({
      file,
      message: `Unknown writing route '${urlPath}'.`,
      line,
    });
    return;
  }

  if (normalized.startsWith('/courses/')) {
    const [, courseSlug] = normalized.split('/').filter(Boolean);
    if (!courseSlug) {
      issues.push({
        file,
        message: `Missing course slug for link '${urlPath}'.`,
        line,
      });
      return;
    }

    if (!courseDirectories.has(courseSlug)) {
      issues.push({
        file,
        message: `Unknown course '${courseSlug}' for link '${urlPath}'.`,
        line,
      });
      return;
    }

    issues.push({
      file,
      message: `Unknown course route '${urlPath}'.`,
      line,
    });
    return;
  }

  if (normalized.startsWith('/projects/')) {
    if (!routePaths.has(normalized)) {
      issues.push({
        file,
        message: `Unknown project route '${urlPath}'.`,
        line,
      });
    }
    return;
  }

  const staticAssetPath = path.join(websiteStaticRoot, normalized.slice(1));
  if (!existsSync(staticAssetPath)) {
    issues.push({
      file,
      message: `Missing static asset for link '${urlPath}'.`,
      line,
    });
  }
};

let publishedImagePaths: Set<string> | undefined;

/**
 * Whether the image manifest describes the file at a path. Image files are not in git, so a
 * published image is a valid link target whether or not its file has been downloaded here.
 */
const isPublishedImage = (absolutePath: string): boolean => {
  if (!publishedImagePaths) {
    const manifest = JSON.parse(
      readFileSync(path.join(repositoryRoot, 'image-manifest.json'), 'utf8'),
    ) as { images?: Record<string, unknown> };
    publishedImagePaths = new Set(Object.keys(manifest.images ?? {}));
  }
  return publishedImagePaths.has(
    path.relative(repositoryRoot, absolutePath).split(path.sep).join('/'),
  );
};

const validateRelativeLink = (
  file: string,
  urlPath: string,
  issues: ContentValidationIssue[],
  line?: number,
): void => {
  const resolvedPath = path.resolve(path.dirname(resolveRepositoryPath(file)), urlPath);
  const contentRoots = [writingRoot, coursesRoot, projectsRoot];
  const isInsideContentRoot = contentRoots.some((root) => {
    const relativeToRoot = path.relative(root, resolvedPath);
    return (
      relativeToRoot === '' ||
      (!relativeToRoot.startsWith('..') && !path.isAbsolute(relativeToRoot))
    );
  });

  if (!isInsideContentRoot) {
    issues.push({
      file,
      message: `Relative link escapes content roots: '${urlPath}'.`,
      line,
    });
    return;
  }

  if (!fileExists(resolvedPath) && !isPublishedImage(resolvedPath)) {
    issues.push({
      file,
      message: `Missing asset or file for link '${urlPath}'.`,
      line,
    });
  }
};

export const validateMarkdownLinks = (
  file: string,
  tree: Root,
  headingAnchors: Set<string>,
  routePaths: Set<string>,
  courseDirectories: Set<string>,
  issues: ContentValidationIssue[],
): void => {
  visit(tree, ['link', 'image', 'definition'], (node) => {
    const url = String((node as MarkdownReferenceNode).url ?? '').trim();
    if (!url) return;
    const line = node.position?.start.line;
    if (url.startsWith('#')) {
      validateHeadingAnchor(file, url, headingAnchors, issues, line);
      return;
    }
    if (isExternalUrl(url)) return;

    const normalizedUrl = stripQueryAndHash(url);
    if (!normalizedUrl) return;

    if (normalizedUrl.startsWith('/')) {
      validateRootLink(file, normalizedUrl, routePaths, courseDirectories, issues, line);
      return;
    }

    validateRelativeLink(file, normalizedUrl, issues, line);
  });
};

export const validateCourseContents = (
  file: string,
  contents: CourseContentsData | undefined,
  lessonSlugs: Set<string>,
  issues: ContentValidationIssue[],
): void => {
  // With no index.toml, nothing references the lessons on disk, so every one of
  // them is unreferenced. Name the missing index as the cause rather than
  // implying an index exists that simply omits the lesson.
  if (!contents) {
    for (const slug of lessonSlugs) {
      issues.push({
        file,
        message: `Lesson '${slug}.md' exists on disk but index.toml is missing or unreadable, so nothing references it.`,
        severity: 'warning',
      });
    }
    return;
  }

  const referencedSlugs = new Set<string>();

  for (const unlistedHref of contents.metadata?.unlisted ?? []) {
    const unlistedSlug = unlistedHref.replace(/\.md$/i, '');
    referencedSlugs.add(unlistedSlug);

    if (!lessonSlugs.has(unlistedSlug)) {
      issues.push({
        file,
        message: `index.toml lists missing unlisted lesson '${unlistedHref}'.`,
      });
    }
  }

  for (const section of contents.section ?? []) {
    for (const item of section.item ?? []) {
      const href = item.href?.replace(/\.md$/i, '');
      if (href && !isExternalUrl(href)) {
        referencedSlugs.add(href);
        if (!lessonSlugs.has(href)) {
          issues.push({
            file,
            message: `index.toml references missing lesson '${item.href}'.`,
          });
        }
      }

      for (const related of item.related ?? []) {
        const relatedHref = related.href?.replace(/\.md$/i, '');
        if (relatedHref && !isExternalUrl(relatedHref)) {
          referencedSlugs.add(relatedHref);
          if (!lessonSlugs.has(relatedHref)) {
            issues.push({
              file,
              message: `index.toml references missing related lesson '${related.href}'.`,
            });
          }
        }
      }
    }
  }

  for (const slug of lessonSlugs) {
    if (!referencedSlugs.has(slug)) {
      issues.push({
        file,
        message: `Lesson '${slug}.md' exists on disk but is not referenced in index.toml.`,
        severity: 'warning',
      });
    }
  }
};

export const validateProjectFrontmatterLinks = (
  projectEntries: ProjectIndexEntry[],
  routePaths: Set<string>,
  issues: ContentValidationIssue[],
): void => {
  for (const project of projectEntries) {
    if (!project.writingPath) continue;

    const normalized = normalizeRoutePath(project.writingPath);
    if (!normalized.startsWith('/writing/')) {
      issues.push({
        file: project.sourcePath,
        message: `Project writingPath '${project.writingPath}' must point at a writing route.`,
      });
      continue;
    }

    if (!routePaths.has(normalized)) {
      issues.push({
        file: project.sourcePath,
        message: `Unknown writing route '${project.writingPath}' in project frontmatter.`,
      });
    }
  }
};

export const validateRouteCollisions = (
  writingEntries: WritingIndexEntry[],
  courseEntries: CourseRecord[],
  projectEntries: ProjectIndexEntry[],
  routes: Record<string, ContentRoute>,
  issues: ContentValidationIssue[],
): void => {
  for (const entry of writingEntries) {
    if (writingReservedSlugs.has(entry.slug)) {
      issues.push({
        file: entry.sourcePath,
        message: `Writing slug '${entry.slug}' collides with a reserved route.`,
      });
    }
  }

  for (const course of courseEntries) {
    if (courseReservedSlugs.has(course.slug)) {
      issues.push({
        file: course.sourcePath,
        message: `Course slug '${course.slug}' collides with a reserved route.`,
      });
    }
  }

  for (const project of projectEntries) {
    if (projectReservedSlugs.has(project.slug)) {
      issues.push({
        file: project.sourcePath,
        message: `Project slug '${project.slug}' collides with a reserved route.`,
      });
    }
  }

  for (const routePath of Object.keys(routes)) {
    if (staticRoutes.has(routePath)) {
      issues.push({
        file: routes[routePath].sourcePath,
        message: `Route '${routePath}' collides with an existing static route.`,
      });
    }
  }
};
