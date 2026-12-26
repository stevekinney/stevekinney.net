import {
  courseFullTextPath,
  courseIndexPath,
  markdownTwinPath,
  SITE_FULL_TEXT_PATH,
} from '@stevekinney/utilities/agent-text-paths';
import {
  coursesIndex,
  experimentsIndex,
  getWritingPageTitle,
  privacyIndex,
  projectsIndex,
  termsIndex,
  writingIndex,
} from '@stevekinney/utilities/index-pages';
import {
  description as siteDescription,
  title as siteTitle,
  url,
} from '@stevekinney/utilities/metadata';
import { buildWritingPageHref, paginate, POSTS_PER_PAGE } from '@stevekinney/utilities/pagination';
import type {
  CourseIndexEntry,
  LessonIndexEntry,
  ProjectIndexEntry,
  WritingIndexEntry,
} from '@stevekinney/utilities/content-types';

import { experiments, type Experiment } from '$lib/experiments/registry';
import {
  getCourseEntry,
  getCourseIndex,
  getGeneratedContent,
  getLessonRoute,
  getPostIndex,
  getProjectEntry,
  getProjectIndex,
  getWritingEntry,
} from '$lib/server/content';
import { getFeaturedExperiments, getFeaturedProjects } from '$lib/server/featured';
import { listCourse } from '$lib/server/llms';
import {
  loadRawCourseLesson,
  loadRawCourseReadme,
  loadRawProjectContent,
  loadRawWritingContent,
} from '$lib/server/load-raw-content';

/**
 * The Markdown twin of each page and the two kinds of index. Everything here derives from the
 * generated content data and the experiments registry, so a page added to either appears with no
 * further work. Pages with neither (privacy, terms, each experiment) get their twin from the built
 * HTML in `packages/scripts/agent-text-build.ts`.
 */

const oneLine = (text: string): string => text.replace(/\s+/gu, ' ').trim();
const canonicalUrl = (pathname: string): string => `${url}${pathname}`;
const twinUrl = (pathname: string): string => `${url}${markdownTwinPath(pathname)}`;
const entryLine = (title: string, target: string, description?: string): string =>
  `- [${oneLine(title)}](${target})${description ? `: ${oneLine(description)}` : ''}`;

const twinHeader = (
  title: string,
  description: string,
  pathname: string,
  dates: { date?: string; modified?: string } = {},
): string[] => [
  `# ${oneLine(title)}`,
  '',
  `> ${oneLine(description)}`,
  '',
  `Canonical: ${canonicalUrl(pathname)}`,
  ...(dates.date || dates.modified
    ? [
        [
          dates.date ? `Published: ${dates.date}` : '',
          dates.modified ? `Modified: ${dates.modified}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ]
    : []),
  '',
];

const finish = (lines: string[]): string => `${lines.join('\n').replace(/\n+$/u, '')}\n`;

export const renderWritingTwin = async (slug: string): Promise<string> => {
  const post = getWritingEntry(slug);
  if (!post) throw new Error(`Writing route not found for '${slug}'.`);
  return finish([
    ...twinHeader(post.title, post.description, post.path, post),
    await loadRawWritingContent(slug),
  ]);
};

export const renderProjectTwin = async (slug: string): Promise<string> => {
  const project = getProjectEntry(slug);
  if (!project) throw new Error(`Project route not found for '${slug}'.`);
  return finish([
    ...twinHeader(project.name, project.description, project.path),
    `- GitHub: ${project.githubUrl}`,
    ...(project.productionUrl ? [`- Production: ${project.productionUrl}`] : []),
    ...(project.writingPath ? [`- Related writing: ${twinUrl(project.writingPath)}`] : []),
    ...(project.youtubeUrl ? [`- YouTube: ${project.youtubeUrl}`] : []),
    '',
    await loadRawProjectContent(slug),
  ]);
};

export const renderCourseTwin = async (courseSlug: string): Promise<string> => {
  const course = getCourseEntry(courseSlug);
  if (!course) throw new Error(`Course route not found for '${courseSlug}'.`);
  return finish([
    ...twinHeader(course.title, course.description, course.path, course),
    `Lessons: ${canonicalUrl(courseIndexPath(course.slug))} · Full text: ${canonicalUrl(courseFullTextPath(course.slug))}`,
    '',
    await loadRawCourseReadme(course.slug),
  ]);
};

export const renderLessonTwin = async (courseSlug: string, lessonSlug: string): Promise<string> => {
  const course = getCourseEntry(courseSlug);
  const lesson = getLessonRoute(courseSlug, lessonSlug);
  if (!course || !lesson) {
    throw new Error(`Lesson route not found for '${courseSlug}/${lessonSlug}'.`);
  }
  return finish([
    ...twinHeader(lesson.title, lesson.description, lesson.path, lesson),
    `Course: [${oneLine(course.title)}](${twinUrl(course.path)}) · [All lessons](${canonicalUrl(courseIndexPath(course.slug))})`,
    '',
    await loadRawCourseLesson(courseSlug, lessonSlug),
  ]);
};

const postLine = (post: WritingIndexEntry): string =>
  entryLine(post.title, twinUrl(post.path), `${post.description} Published ${post.date}.`);
const courseLine = (course: CourseIndexEntry): string =>
  entryLine(course.title, twinUrl(course.path), course.description);
const projectLine = (project: ProjectIndexEntry): string =>
  entryLine(project.name, twinUrl(project.path), project.description);
const experimentLine = (experiment: Experiment): string =>
  entryLine(experiment.title, twinUrl(experiment.path), experiment.description);
const experimentLines = (): string[] => experiments.map(experimentLine);

export const renderHomeTwin = (): string =>
  finish([
    ...twinHeader(siteTitle, siteDescription, '/'),
    '## Recent writing',
    '',
    ...getPostIndex().slice(0, POSTS_PER_PAGE).map(postLine),
    '',
    `More: [all writing](${twinUrl('/writing')})`,
    '',
    '## Courses',
    '',
    ...getCourseIndex().map(courseLine),
    '',
    '## Projects',
    '',
    ...getFeaturedProjects().map(projectLine),
    '',
    `More: [all projects](${twinUrl('/projects')})`,
    '',
    '## Experiments',
    '',
    ...getFeaturedExperiments().map(experimentLine),
    '',
    `More: [all experiments](${twinUrl('/experiments')})`,
  ]);

/** Page one is `/writing`; later pages are `/writing/page/N`. */
export const renderWritingIndexTwin = (page: number): string => {
  const { items, currentPage, totalPages } = paginate(getPostIndex(), page);
  const pathname = buildWritingPageHref(currentPage);
  const neighbours = [
    ...(currentPage > 1
      ? [`Previous: [page ${currentPage - 1}](${twinUrl(buildWritingPageHref(currentPage - 1))})`]
      : []),
    ...(currentPage < totalPages
      ? [`Next: [page ${currentPage + 1}](${twinUrl(buildWritingPageHref(currentPage + 1))})`]
      : []),
  ];
  return finish([
    ...twinHeader(
      currentPage === 1 ? writingIndex.title : getWritingPageTitle(currentPage),
      writingIndex.description,
      pathname,
    ),
    `Page ${currentPage} of ${totalPages}.`,
    '',
    ...items.map(postLine),
    '',
    ...neighbours.map((line) => `${line}  `),
  ]);
};

export const renderCoursesIndexTwin = (): string =>
  finish([
    ...twinHeader(coursesIndex.title, coursesIndex.description, '/courses'),
    ...getCourseIndex().map(courseLine),
  ]);

export const renderProjectsIndexTwin = (): string =>
  finish([
    ...twinHeader(projectsIndex.title, projectsIndex.description, '/projects'),
    ...getProjectIndex().map(projectLine),
  ]);

export const renderExperimentsIndexTwin = (): string =>
  finish([
    ...twinHeader(experimentsIndex.title, experimentsIndex.description, '/experiments'),
    ...experimentLines(),
  ]);

const lessonLine = (lesson: LessonIndexEntry): string =>
  entryLine(lesson.title, twinUrl(lesson.path), lesson.description);

/** `/llms.txt`: the llms.txt format (H1, blockquote, H2 sections of links with descriptions). */
export const renderSiteIndex = (): string =>
  finish([
    `# ${siteTitle}`,
    '',
    `> ${siteDescription}`,
    '',
    `Every page on this site has a Markdown twin at its own address plus \`.md\` (the home page's is \`/index.md\`). Every link below goes to a twin. Each course has an index of its lessons at \`/courses/<course>/llms.txt\` and its full text at \`/courses/<course>/llms-full.txt\`.`,
    '',
    '## Writing',
    '',
    ...getPostIndex().map(postLine),
    '',
    '## Courses',
    '',
    ...getCourseIndex().map(
      (course) =>
        `${courseLine(course)} ([lessons](${canonicalUrl(courseIndexPath(course.slug))}), [full text](${canonicalUrl(courseFullTextPath(course.slug))}))`,
    ),
    '',
    '## Projects',
    '',
    ...getProjectIndex().map(projectLine),
    '',
    '## Experiments',
    '',
    ...experimentLines(),
    '',
    '## Pages',
    '',
    entryLine(siteTitle, twinUrl('/'), 'The home page.'),
    entryLine(writingIndex.title, twinUrl('/writing'), writingIndex.description),
    entryLine(coursesIndex.title, twinUrl('/courses'), coursesIndex.description),
    entryLine(projectsIndex.title, twinUrl('/projects'), projectsIndex.description),
    entryLine(experimentsIndex.title, twinUrl('/experiments'), experimentsIndex.description),
    entryLine(privacyIndex.title, twinUrl('/privacy'), privacyIndex.description),
    entryLine(termsIndex.title, twinUrl('/terms'), termsIndex.description),
    '',
    '## Optional',
    '',
    entryLine('Full text of everything except courses', canonicalUrl(SITE_FULL_TEXT_PATH)),
    entryLine('RSS feed', canonicalUrl('/writing/rss')),
    entryLine('Sitemap', canonicalUrl('/sitemap.xml')),
  ]);

/** `/courses/<course>/llms.txt`: the course's lessons in course order, each linking its twin. */
export const renderCourseIndex = (courseSlug: string): string => {
  const course = getCourseEntry(courseSlug);
  if (!course) throw new Error(`Course route not found for '${courseSlug}'.`);
  const { sections, additional } = listCourse(course);
  const lessonsByPath = new Map(
    getGeneratedContent()
      .lessons.filter((lesson) => lesson.courseSlug === course.slug)
      .map((lesson) => [lesson.path, lesson]),
  );

  const listed = new Set<string>();
  const sectionLines = sections.flatMap((section) => {
    const lines = section.entries.flatMap((entry) => {
      const lesson = lessonsByPath.get(entry.target);
      if (!lesson) {
        return /^https?:/u.test(entry.target) ? [entryLine(entry.title, entry.target)] : [];
      }
      if (listed.has(lesson.path)) return [];
      listed.add(lesson.path);
      return [lessonLine(lesson)];
    });
    return lines.length ? [`## ${oneLine(section.title ?? 'Lessons')}`, '', ...lines, ''] : [];
  });

  return finish([
    `# ${oneLine(course.title)}`,
    '',
    `> ${oneLine(course.description)}`,
    '',
    `Lessons in course order. Each link goes to the lesson's Markdown twin. The course page is [${oneLine(course.title)}](${twinUrl(course.path)}); the full text of the whole course is one file at ${canonicalUrl(courseFullTextPath(course.slug))}.`,
    '',
    ...sectionLines,
    ...(additional.length ? ['## Additional lessons', '', ...additional.map(lessonLine), ''] : []),
    '## Optional',
    '',
    entryLine('Full text of this course', canonicalUrl(courseFullTextPath(course.slug))),
    entryLine('All courses', twinUrl('/courses')),
    entryLine('Site index', canonicalUrl('/llms.txt')),
  ]);
};

export const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';

export const markdownResponse = (body: string): Response =>
  new Response(body, { headers: { 'Content-Type': MARKDOWN_CONTENT_TYPE } });
