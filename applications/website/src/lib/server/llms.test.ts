import { describe, expect, it, vi } from 'vitest';
import { toString } from 'mdast-util-to-string';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';

const state = vi.hoisted(() => ({
  course: {
    slug: 'testing',
    title: 'Testing',
    description: 'Learn testing.',
    date: '2024-01-01',
    modified: '2024-02-01T00:00:00.000Z',
    sourcePath: 'courses/testing/README.md',
    sourceHash: 'course-hash',
    path: '/courses/testing',
    contents: {
      section: [
        {
          title: 'Basics',
          item: [
            { title: 'Playground', href: 'https://play.tailwindcss.com/' },
            {
              title: 'The Basics',
              href: 'the-basics.md',
              related: [
                { title: 'Exercises', href: 'exercises.md' },
                { title: 'The Basics again', href: 'the-basics.md' },
                { title: 'External tool', href: 'https://example.com/tool?mode=full' },
              ],
            },
          ],
        },
      ],
    },
  },
  lessons: [
    {
      title: 'The Basics',
      description: 'Basics.',
      slug: 'the-basics',
      path: '/courses/testing/the-basics',
      courseSlug: 'testing',
      modified: undefined,
    },
    {
      title: 'Exercises',
      description: 'Exercises.',
      slug: 'exercises',
      path: '/courses/testing/exercises',
      courseSlug: 'testing',
      modified: undefined,
    },
    {
      title: 'Zed Lesson',
      description: 'Additional.',
      slug: 'zed-lesson',
      path: '/courses/testing/zed-lesson',
      courseSlug: 'testing',
      modified: '2024-03-01T00:00:00.000Z',
    },
  ],
}));

vi.mock('$lib/server/content', () => ({
  getGeneratedContent: () => ({ courses: [state.course], lessons: state.lessons }),
  getPostIndex: () => [],
  getCourseIndex: () => [state.course],
  getProjectIndex: () => [],
  getCourseEntry: (slug: string) => (slug === state.course.slug ? state.course : undefined),
  getLessonRoute: (courseSlug: string, lessonSlug: string) =>
    state.lessons.find((lesson) => lesson.courseSlug === courseSlug && lesson.slug === lessonSlug),
}));

vi.mock('$lib/server/load-raw-content', () => ({
  loadRawCourseReadme: async () =>
    'course-body\n\n# Course body heading\n\n## Course subheading\n\nSetext body heading\nwith *inline formatting*\n====================\n\n```md\n# literal\n```',
  loadRawCourseLesson: async (_courseSlug: string, lessonSlug: string) =>
    lessonSlug +
    '-body\n\n# Lesson body heading\n\n## Lesson subheading\n\n```md\n# literal lesson\n```',
  loadRawWritingContent: async () => 'writing-body',
  loadRawProjectContent: async () => 'project-body',
}));

import {
  listCourse,
  renderCourseExport,
  renderLessonExport,
  renderSiteFullText,
  renderWritingExport,
} from './llms';

describe('LLM content exports', () => {
  it('rejects a missing lesson in an existing course', async () => {
    await expect(renderLessonExport('testing', 'missing-lesson')).rejects.toThrow(
      "Lesson route not found for 'testing/missing-lesson'.",
    );
  });

  it('lists lessons in contents order, related ones after their parent, then the rest', () => {
    const listing = listCourse(state.course);

    expect(listing.lessons.map((lesson) => lesson.slug)).toEqual([
      'the-basics',
      'exercises',
      'zed-lesson',
    ]);
    expect(listing.additional.map((lesson) => lesson.slug)).toEqual(['zed-lesson']);
    expect(listing.sections[0]?.entries.map((entry) => entry.target)).toEqual([
      'https://play.tailwindcss.com/',
      '/courses/testing/the-basics',
      '/courses/testing/exercises',
      '/courses/testing/the-basics',
      'https://example.com/tool?mode=full',
    ]);
  });

  it('preserves index and related links before slug-sorted additional lessons', async () => {
    const output = await renderCourseExport(state.course);

    expect(output).toContain('# Testing');
    expect(output).toContain('### The Basics');
    expect(output.indexOf('[The Basics]')).toBeLessThan(output.indexOf('[Exercises]'));
    expect(output.indexOf('[Playground]')).toBeLessThan(output.indexOf('[The Basics]'));
    expect(output.indexOf('[Exercises]')).toBeLessThan(output.indexOf('### Additional lessons'));
    expect(output).toContain('- [Zed Lesson](https://stevekinney.com/courses/testing/zed-lesson)');
    expect(output).toContain('  - [External tool](https://example.com/tool?mode=full)');
    expect(output).toContain('- [Playground](https://play.tailwindcss.com/)');
    expect(output).not.toContain('/courses/testing/example.com');
    expect(output.match(/exercises-body/g)?.length).toBe(1);
    expect(output.match(/zed-lesson-body/g)?.length).toBe(1);
    expect(output.match(/the-basics-body/g)?.length).toBe(1);
  });

  it('emits per-document metadata and parent course relationships', async () => {
    const lesson = await renderLessonExport('testing', 'zed-lesson');
    expect(lesson).toContain('# Zed Lesson');
    expect(lesson).toContain('Modified: 2024-03-01T00:00:00.000Z');
    expect(lesson).toContain('Course: Testing');
    expect(lesson).toContain('Course URL: https://stevekinney.com/courses/testing');
    expect(lesson).toContain('Canonical: https://stevekinney.com/courses/testing/zed-lesson');
    expect(lesson).toContain('Author: Steve Kinney');
    expect(lesson).toContain('Language: en-US');

    const writing = await renderWritingExport({
      title: 'Writing title',
      description: 'Writing description.',
      date: '2024-01-01',
      modified: '2024-02-01T00:00:00.000Z',
      slug: 'writing-title',
      sourcePath: 'writing/writing-title.md',
      sourceHash: 'writing-hash',
      path: '/writing/writing-title',
    });
    expect(writing).toContain('# Writing title');
    expect(writing).toContain('Date: 2024-01-01');
    expect(writing).toContain('Modified: 2024-02-01T00:00:00.000Z');
  });

  it('keeps courses out of the aggregate export and links their own full text instead', async () => {
    const output = await renderSiteFullText();
    const headings: Array<{ depth: number; text: string }> = [];
    visit(unified().use(remarkParse).parse(output), 'heading', (node) => {
      headings.push({ depth: node.depth, text: toString(node) });
    });

    expect(output).toContain(
      '## Course Walkthroughs\n\n- [Testing](https://stevekinney.com/courses/testing/llms-full.txt): Learn testing.',
    );
    expect(output).not.toContain('the-basics-body');
    expect(output).not.toContain('Course body heading');
    expect(headings.filter(({ depth }) => depth === 1).map(({ text }) => text)).toEqual([
      'Steve Kinney',
    ]);
    expect(headings.filter(({ depth }) => depth === 2).map(({ text }) => text)).toEqual([
      'Blog Posts',
      'Course Walkthroughs',
      'Projects',
    ]);
  });

  it('keeps contextual headings in a course export embedded at a deeper level', async () => {
    const output = await renderCourseExport(state.course, { headingLevel: 3 });

    expect(output).toContain('#### The Basics');
    expect(output).toContain('#### Course body heading');
    expect(output).toContain('##### Course subheading');
    expect(output).toContain('#### Setext body heading with *inline formatting*');
    expect(output).toContain('```md\n# literal\n```');
    expect(output).toContain('##### Lesson body heading');
    expect(output).toContain('###### Lesson subheading');
    expect(output).toContain('```md\n# literal lesson\n```');
  });
});
