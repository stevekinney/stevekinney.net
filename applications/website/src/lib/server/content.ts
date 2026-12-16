import generatedContent from '../../../.generated/content-data.json';

import type {
  ContentRoute,
  CourseContentRoute,
  CourseIndexEntry,
  GeneratedContent,
  LessonContentRoute,
  ProjectContentRoute,
  ProjectIndexEntry,
  WritingContentRoute,
  WritingIndexEntry,
} from '@stevekinney/utilities/content-types';
import { normalizeRoutePath } from '@stevekinney/utilities/routes';

const content = generatedContent as GeneratedContent;

const writingIndexBySlug = new Map(content.writing.map((entry) => [entry.slug, entry]));
const courseIndexBySlug = new Map(content.courses.map((entry) => [entry.slug, entry]));
const projectIndexBySlug = new Map(content.projects.map((entry) => [entry.slug, entry]));

export const getGeneratedContent = (): GeneratedContent => content;

export const getPostIndex = (): WritingIndexEntry[] => content.siteIndex.posts;

export const getCourseIndex = (): CourseIndexEntry[] => content.siteIndex.courses;

export const getProjectIndex = (): ProjectIndexEntry[] => content.siteIndex.projects;

export const getRouteByPath = (pathname: string): ContentRoute | null =>
  content.routes[normalizeRoutePath(pathname)] ?? null;

export const getWritingEntry = (slug: string): WritingIndexEntry | null =>
  writingIndexBySlug.get(slug) ?? null;

export const getCourseEntry = (slug: string): CourseIndexEntry | null =>
  courseIndexBySlug.get(slug) ?? null;

export const getProjectEntry = (slug: string): ProjectIndexEntry | null =>
  projectIndexBySlug.get(slug) ?? null;

export const getWritingRoute = (slug: string): WritingContentRoute | null => {
  const route = getRouteByPath(`/writing/${slug}`);
  return route?.contentType === 'writing' ? route : null;
};

export const getCourseRoute = (courseSlug: string): CourseContentRoute | null => {
  const route = getRouteByPath(`/courses/${courseSlug}`);
  return route?.contentType === 'course' ? route : null;
};

export const getLessonRoute = (
  courseSlug: string,
  lessonSlug: string,
): LessonContentRoute | null => {
  const route = getRouteByPath(`/courses/${courseSlug}/${lessonSlug}`);
  return route?.contentType === 'lesson' ? route : null;
};

export const getProjectRoute = (projectSlug: string): ProjectContentRoute | null => {
  const route = getRouteByPath(`/projects/${projectSlug}`);
  return route?.contentType === 'project' ? route : null;
};

/**
 * The parameters each content page route prerenders, taken from the content itself. The collector
 * also lists a `.md` variant of every slug, left over from the redirects that used to answer those
 * URLs. `.md` addresses now belong to the Markdown twins (the `[slug].md` routes under `src/routes`), so a page
 * route must never prerender them.
 */
export const getPrerenderEntries = () => ({
  writing: content.writing.map(({ slug }) => ({ slug })),
  courses: content.courses.map(({ slug }) => ({ course: slug })),
  lessons: content.lessons.map(({ courseSlug, slug }) => ({ course: courseSlug, lesson: slug })),
  projects: content.projects.map(({ slug }) => ({ project: slug })),
});
