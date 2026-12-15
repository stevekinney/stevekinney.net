import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';
import { createHash } from 'node:crypto';
import path from 'node:path';

import fg from 'fast-glob';

import type {
  CourseContentsData,
  ContentRoute,
  GeneratedContent,
  ProjectIndexEntry,
  SiteContentIndex,
  WritingIndexEntry,
} from '@stevekinney/utilities/content-types';
import { normalizePath } from '@stevekinney/utilities/frontmatter';

import { repositoryRoot } from '../content-paths.ts';

import { lessonReservedSlugs } from './constants.ts';
import {
  fileExists,
  hashContents,
  loadMarkdownSource,
  loadMarkdownSourceFromRaw,
  readText,
  relativeSourcePath,
} from './markdown.ts';
import { normalizeListProperty } from './publication.ts';
import type {
  ContentValidationIssue,
  ContentRepository,
  CourseContentsSource,
  CourseRecord,
  LessonRecord,
  MarkdownSource,
  ProjectRecord,
} from './types.ts';
import type { ContentHistory } from './git-history.ts';
import {
  optionalString,
  optionalStringArray,
  requiredString,
  safeDateString,
  validateCourseContents,
  validateUrlFrontmatter,
} from './validation.ts';

const compareByDate = (left: { date: string }, right: { date: string }): number =>
  new Date(right.date).getTime() - new Date(left.date).getTime();

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const loadCourseContentsSource = async (
  absolutePath: string,
  issues: ContentValidationIssue[],
): Promise<CourseContentsSource | undefined> => {
  if (!fileExists(absolutePath)) {
    return undefined;
  }

  const sourcePath = relativeSourcePath(absolutePath);
  const raw = await readText(absolutePath);

  try {
    return {
      sourcePath,
      sourceHash: hashContents(raw),
      contents: Bun.TOML.parse(raw) as CourseContentsData,
    };
  } catch (error) {
    issues.push({
      file: sourcePath,
      message: `Failed to parse index.toml: ${(error as Error).message}`,
    });

    return {
      sourcePath,
      sourceHash: hashContents(raw),
    };
  }
};

export const buildWritingEntry = async (
  source: MarkdownSource,
  issues: ContentValidationIssue[],
  history: ContentHistory,
): Promise<WritingIndexEntry> => {
  const { data, sourceHash, sourcePath } = source;
  const slug = path.basename(source.absolutePath, '.md');
  const date = safeDateString(sourcePath, data.date, 'date', issues);

  return {
    title: requiredString(sourcePath, data.title, 'title', issues),
    description: requiredString(sourcePath, data.description, 'description', issues),
    date,
    modified: history.modified.get(sourcePath) ?? (date ? new Date(date).toISOString() : undefined),
    slug,
    sourcePath,
    sourceHash,
    path: `/writing/${slug}`,
  };
};

export const buildCourseEntry = async (
  courseDirectory: string,
  issues: ContentValidationIssue[],
  history: ContentHistory,
  sourceCache?: ReadonlyMap<string, string>,
): Promise<CourseRecord | null> => {
  const courseSlug = path.basename(courseDirectory);
  const readmePath = path.join(courseDirectory, 'README.md');
  const contentsPath = path.join(courseDirectory, 'index.toml');

  if (!fileExists(readmePath)) {
    issues.push({
      file: normalizePath(path.relative(repositoryRoot, readmePath)),
      message: 'Missing course README.md.',
    });

    return null;
  }

  const cachedReadme = sourceCache?.get(relativeSourcePath(readmePath));
  const readmeSource =
    cachedReadme !== undefined
      ? loadMarkdownSourceFromRaw(readmePath, cachedReadme, issues)
      : await loadMarkdownSource(readmePath, issues);
  const { data } = readmeSource;
  const lessons: LessonRecord[] = [];
  const courseTitle = requiredString(readmeSource.sourcePath, data.title, 'title', issues);

  const lessonFiles = await fg('*.md', {
    cwd: courseDirectory,
    absolute: true,
    onlyFiles: true,
  });

  const lessonSlugSet = new Set<string>();

  for (const lessonPath of lessonFiles.sort()) {
    if (path.basename(lessonPath) === 'README.md') continue;

    const lessonSlug = path.basename(lessonPath, '.md');
    if (lessonReservedSlugs.has(lessonSlug)) {
      issues.push({
        file: relativeSourcePath(lessonPath),
        message: `Lesson slug '${lessonSlug}' collides with a reserved route.`,
      });
    }

    if (lessonSlugSet.has(lessonSlug)) {
      issues.push({
        file: relativeSourcePath(lessonPath),
        message: `Duplicate lesson slug '${lessonSlug}' in course '${courseSlug}'.`,
      });
      continue;
    }

    lessonSlugSet.add(lessonSlug);

    const cachedSource = sourceCache?.get(relativeSourcePath(lessonPath));
    const lessonSource =
      cachedSource !== undefined
        ? loadMarkdownSourceFromRaw(lessonPath, cachedSource, issues)
        : await loadMarkdownSource(lessonPath, issues);
    const sourcePath = lessonSource.sourcePath;

    lessons.push({
      title: requiredString(sourcePath, lessonSource.data.title, 'title', issues),
      description: requiredString(sourcePath, lessonSource.data.description, 'description', issues),
      modified: history.modified.get(sourcePath),
      slug: lessonSlug,
      courseSlug,
      courseTitle,
      tags: normalizeListProperty(lessonSource, 'tags', issues),
      sourcePath,
      sourceHash: lessonSource.sourceHash,
      path: `/courses/${courseSlug}/${lessonSlug}`,
      source: lessonSource,
    });
  }

  const courseContentsSource = await loadCourseContentsSource(contentsPath, issues);
  validateCourseContents(
    courseContentsSource?.sourcePath ?? relativeSourcePath(contentsPath),
    courseContentsSource?.contents,
    lessonSlugSet,
    issues,
  );
  const date = safeDateString(readmeSource.sourcePath, data.date, 'date', issues);

  return {
    title: courseTitle,
    description: requiredString(readmeSource.sourcePath, data.description, 'description', issues),
    date,
    modified: history.courses.get(courseSlug) ?? (date ? new Date(date).toISOString() : undefined),
    slug: courseSlug,
    sourcePath: readmeSource.sourcePath,
    sourceHash: readmeSource.sourceHash,
    path: `/courses/${courseSlug}`,
    contents: courseContentsSource?.contents,
    source: readmeSource,
    contentsSource: courseContentsSource,
    lessons,
  };
};

export const buildProjectEntry = async (
  source: MarkdownSource,
  issues: ContentValidationIssue[],
  history: ContentHistory,
): Promise<ProjectRecord> => {
  const { data, sourceHash, sourcePath } = source;
  const slug = path.basename(source.absolutePath, '.md');
  const githubUrl = requiredString(sourcePath, data.githubUrl, 'githubUrl', issues);
  const npmPackages = optionalStringArray(sourcePath, data.npmPackages, 'npmPackages', issues);
  const productionUrl = optionalString(sourcePath, data.productionUrl, 'productionUrl', issues);
  const writingPath = optionalString(sourcePath, data.writingPath, 'writingPath', issues);
  const youtubeUrl = optionalString(sourcePath, data.youtubeUrl, 'youtubeUrl', issues);

  validateUrlFrontmatter(sourcePath, githubUrl, 'githubUrl', issues);
  validateUrlFrontmatter(sourcePath, productionUrl, 'productionUrl', issues);
  validateUrlFrontmatter(sourcePath, youtubeUrl, 'youtubeUrl', issues);

  return {
    name: requiredString(sourcePath, data.name, 'name', issues),
    description: requiredString(sourcePath, data.description, 'description', issues),
    githubUrl,
    ...(npmPackages ? { npmPackages } : {}),
    ...(productionUrl ? { productionUrl } : {}),
    ...(writingPath ? { writingPath } : {}),
    ...(youtubeUrl ? { youtubeUrl } : {}),
    ...(history.modified.has(sourcePath) ? { modified: history.modified.get(sourcePath) } : {}),
    slug,
    sourcePath,
    sourceHash,
    path: `/projects/${slug}`,
    source,
  };
};

export const buildRoutes = (
  writingEntries: WritingIndexEntry[],
  courseEntries: CourseRecord[],
  projectEntries: ProjectRecord[],
): Record<string, ContentRoute> => {
  const routes = new Map<string, ContentRoute>();

  for (const entry of writingEntries) {
    routes.set(entry.path, {
      ...entry,
      llmsPath: `${entry.path}/llms.txt`,
      openGraphPath: `${entry.path}/open-graph.jpg`,
      contentType: 'writing',
    });
  }

  for (const course of courseEntries) {
    routes.set(course.path, {
      path: course.path,
      title: course.title,
      description: course.description,
      date: course.date,
      modified: course.modified,
      sourcePath: course.sourcePath,
      sourceHash: course.sourceHash,
      llmsPath: `${course.path}/llms.txt`,
      openGraphPath: `${course.path}/open-graph.jpg`,
      contentType: 'course',
      courseSlug: course.slug,
      contents: course.contents,
    });

    for (const lesson of course.lessons) {
      routes.set(lesson.path, {
        path: lesson.path,
        title: lesson.title,
        description: lesson.description,
        modified: lesson.modified,
        sourcePath: lesson.sourcePath,
        sourceHash: lesson.sourceHash,
        llmsPath: `${lesson.path}/llms.txt`,
        openGraphPath: `${lesson.path}/open-graph.jpg`,
        contentType: 'lesson',
        courseSlug: lesson.courseSlug,
        courseTitle: lesson.courseTitle,
        lessonSlug: lesson.slug,
      });
    }
  }

  for (const project of projectEntries) {
    routes.set(project.path, {
      path: project.path,
      title: project.name,
      description: project.description,
      ...(project.modified ? { modified: project.modified } : {}),
      sourcePath: project.sourcePath,
      sourceHash: project.sourceHash,
      llmsPath: `${project.path}/llms.txt`,
      openGraphPath: `${project.path}/open-graph.jpg`,
      contentType: 'project',
      projectSlug: project.slug,
      name: project.name,
      githubUrl: project.githubUrl,
      ...(project.npmPackages ? { npmPackages: project.npmPackages } : {}),
      ...(project.productionUrl ? { productionUrl: project.productionUrl } : {}),
      ...(project.writingPath ? { writingPath: project.writingPath } : {}),
      ...(project.youtubeUrl ? { youtubeUrl: project.youtubeUrl } : {}),
    });
  }

  return Object.fromEntries(
    [...routes.entries()].sort(([left], [right]) => compareByCodeUnit(left, right)),
  );
};

export const buildRepositoryHash = (
  sourceHashes: Map<string, string>,
  history: Pick<ContentHistory, 'modified' | 'courses'>,
): string =>
  createHash('sha256')
    .update(
      [...sourceHashes.entries()]
        .sort(([left], [right]) => compareByCodeUnit(left, right))
        .map(([sourceFile, sourceHash]) => `${sourceFile}:${sourceHash}`)
        .join('|'),
    )
    .update(
      JSON.stringify({
        modified: [...history.modified].sort(([left], [right]) => compareByCodeUnit(left, right)),
        courses: [...history.courses].sort(([left], [right]) => compareByCodeUnit(left, right)),
      }),
    )
    .digest('hex');

export const buildSiteIndex = (
  writingEntries: WritingIndexEntry[],
  courseEntries: CourseRecord[],
  projectEntries: ProjectRecord[],
): Pick<ContentRepository, 'lessons' | 'siteIndex'> => {
  const lessonEntries = courseEntries
    .flatMap((course) => course.lessons)
    .map(({ source: _source, ...lesson }) => lesson)
    .sort(
      (left, right) =>
        compareByCodeUnit(left.courseSlug, right.courseSlug) ||
        compareByCodeUnit(left.slug, right.slug),
    );
  const siteIndex: SiteContentIndex = {
    posts: [...writingEntries].sort(compareByDate),
    courses: [...courseEntries]
      .map(
        ({ lessons: _lessons, source: _source, contentsSource: _contentsSource, ...course }) =>
          course,
      )
      .sort(compareByDate),
    projects: [...projectEntries]
      .map(({ source: _source, ...project }) => project)
      // Shown to readers, so ordered by English collation; a named locale gives every machine the same order.
      .sort((left, right) => left.name.localeCompare(right.name, 'en')),
  };

  return {
    lessons: lessonEntries,
    siteIndex,
  };
};

export const buildPrerenderEntries = (
  writingEntries: WritingIndexEntry[],
  courseEntries: CourseRecord[],
  lessonEntries: ContentRepository['lessons'],
  projectEntries: ProjectIndexEntry[],
): GeneratedContent['prerenderEntries'] => {
  const uniqueLessonRedirectSlugs = lessonEntries
    .reduce<Map<string, string | null>>((map, lesson) => {
      const existing = map.get(lesson.slug);
      if (existing && existing !== lesson.courseSlug) {
        map.set(lesson.slug, null);
      } else if (!map.has(lesson.slug)) {
        map.set(lesson.slug, lesson.courseSlug);
      }

      return map;
    }, new Map<string, string | null>())
    .entries();

  const legacyCourseRedirectEntries = unique([
    ...courseEntries.map((entry) => `${entry.slug}.md`),
    ...[...uniqueLessonRedirectSlugs]
      .filter(([, courseSlug]) => courseSlug !== null)
      .map(([lessonSlug]) => `${lessonSlug}.md`),
  ]).map((course) => ({ course }));

  return {
    writing: [
      ...writingEntries.map((entry) => ({ slug: entry.slug })),
      ...writingEntries.map((entry) => ({ slug: `${entry.slug}.md` })),
    ],
    courses: [
      ...courseEntries.map((entry) => ({ course: entry.slug })),
      ...legacyCourseRedirectEntries,
    ],
    lessons: [
      ...lessonEntries.map((entry) => ({ course: entry.courseSlug, lesson: entry.slug })),
      ...lessonEntries.map((entry) => ({ course: entry.courseSlug, lesson: `${entry.slug}.md` })),
    ],
    projects: projectEntries.map((entry) => ({ project: entry.slug })),
  };
};
