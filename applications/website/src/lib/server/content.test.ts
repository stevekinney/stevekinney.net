import { describe, expect, it } from 'vitest';

import {
  getCourseRoute,
  getGeneratedContent,
  getLessonRoute,
  getPostIndex,
  getPrerenderEntries,
  getProjectIndex,
  getProjectRoute,
  getWritingRoute,
} from './content';

describe('generated content lookups', () => {
  it('returns generated writing metadata from the shared content artifact', () => {
    const route = getWritingRoute('setup-python');

    expect(route).toMatchObject({
      contentType: 'writing',
      slug: 'setup-python',
      sourcePath: 'writing/setup-python.md',
    });
  });

  it('returns generated course and lesson metadata', () => {
    const course = getCourseRoute('testing');
    const lesson = getLessonRoute('testing', 'the-basics');

    expect(course).toMatchObject({
      contentType: 'course',
      courseSlug: 'testing',
      sourcePath: 'courses/testing/README.md',
    });
    expect(lesson).toMatchObject({
      contentType: 'lesson',
      courseSlug: 'testing',
      lessonSlug: 'the-basics',
      sourcePath: 'courses/testing/the-basics.md',
    });
  });

  it('returns generated project metadata', () => {
    const project = getProjectRoute('weft');

    expect(project).toMatchObject({
      contentType: 'project',
      projectSlug: 'weft',
      sourcePath: 'projects/weft.md',
      githubUrl: 'https://github.com/stevekinney/weft',
      npmPackages: ['@lostgradient/weft'],
    });
  });

  it('does not resolve a `.md` course address: those belong to the Markdown twins', () => {
    expect(getCourseRoute('testing.md')).toBeNull();
  });

  it('keeps the writing index sorted for listing pages and feeds', () => {
    const [first, second] = getPostIndex();

    expect(new Date(first.date).getTime()).toBeGreaterThanOrEqual(new Date(second.date).getTime());
  });

  it('keeps the project index sorted by project name', () => {
    const [first, second] = getProjectIndex();

    expect(first.name.localeCompare(second.name)).toBeLessThanOrEqual(0);
  });

  it('prerenders canonical content detail routes and never a `.md` address', () => {
    const entries = getPrerenderEntries();

    expect(entries.writing).toContainEqual({ slug: 'setup-python' });
    expect(entries.writing).not.toContainEqual({ slug: 'setup-python.md' });

    expect(entries.courses).toContainEqual({ course: 'testing' });
    expect(entries.courses).not.toContainEqual({ course: 'testing.md' });
    expect(entries.courses).not.toContainEqual({ course: 'the-basics.md' });

    expect(entries.lessons).toContainEqual({ course: 'testing', lesson: 'the-basics' });
    expect(entries.lessons).not.toContainEqual({ course: 'testing', lesson: 'the-basics.md' });

    expect(entries.projects).toContainEqual({ project: 'weft' });
  });

  it('lists every piece of content once, with no `.md` entry', () => {
    const entries = getPrerenderEntries();
    const content = getGeneratedContent();

    expect(entries.writing).toHaveLength(content.writing.length);
    expect(entries.courses).toHaveLength(content.courses.length);
    expect(entries.lessons).toHaveLength(content.lessons.length);
    expect(entries.projects).toHaveLength(content.projects.length);
    for (const entry of [
      ...entries.writing,
      ...entries.courses,
      ...entries.lessons,
      ...entries.projects,
    ]) {
      for (const value of Object.values(entry)) expect(value.toLowerCase()).not.toMatch(/\.md$/);
    }
  });
});
