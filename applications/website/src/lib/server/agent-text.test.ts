import { describe, expect, it } from 'vitest';

import { markdownTwinPath } from '@stevekinney/utilities/agent-text-paths';
import { url } from '@stevekinney/utilities/metadata';
import { POSTS_PER_PAGE } from '@stevekinney/utilities/pagination';

import { experiments } from '$lib/experiments/registry';

import {
  renderCourseIndex,
  renderCourseTwin,
  renderCoursesIndexTwin,
  renderExperimentsIndexTwin,
  renderHomeTwin,
  renderLessonTwin,
  renderProjectTwin,
  renderProjectsIndexTwin,
  renderSiteIndex,
  renderWritingIndexTwin,
  renderWritingTwin,
} from './agent-text';
import { getGeneratedContent } from './content';
import { getFeaturedExperiments, getFeaturedProjects } from './featured';

const content = getGeneratedContent();
const twin = (path: string): string => `${url}${markdownTwinPath(path)}`;

describe('content twins', () => {
  it('open with the title, the description and the canonical URL, then the document', async () => {
    const post = content.writing.find((entry) => entry.slug === 'build-temporal-workflow');
    expect(post).toBeDefined();
    const output = await renderWritingTwin('build-temporal-workflow');

    expect(output.startsWith(`# ${post?.title}\n\n> `)).toBe(true);
    expect(output).toContain(`Canonical: ${url}/writing/build-temporal-workflow\n`);
    expect(output.endsWith('\n')).toBe(true);
  });

  it('fixes the link that used to answer 404', async () => {
    const output = await renderWritingTwin('build-temporal-workflow');

    expect(output).not.toContain('](./cursor-rules-temporal-typescript.md)');
    expect(output).toContain(`](${url}/writing/cursor-rules-temporal-typescript)`);
  });

  it('cover courses, lessons and projects, each pointing at its own canonical page', async () => {
    const course = content.courses[0];
    const lesson = content.lessons.find((entry) => entry.courseSlug === course.slug);
    const project = content.projects[0];
    if (!lesson) throw new Error('The first course has no lessons.');

    expect(await renderCourseTwin(course.slug)).toContain(`Canonical: ${url}${course.path}\n`);
    expect(await renderLessonTwin(course.slug, lesson.slug)).toContain(
      `Canonical: ${url}${lesson.path}\n`,
    );
    expect(await renderProjectTwin(project.slug)).toContain(`Canonical: ${url}${project.path}\n`);
  });

  it('throw for a page that does not exist', async () => {
    await expect(renderWritingTwin('no-such-post')).rejects.toThrow();
    await expect(renderLessonTwin('testing', 'no-such-lesson')).rejects.toThrow();
  });

  it('leave no relative link target in any post, project, course or lesson', async () => {
    const outputs = [
      ...(await Promise.all(content.writing.map((entry) => renderWritingTwin(entry.slug)))),
      ...(await Promise.all(content.projects.map((entry) => renderProjectTwin(entry.slug)))),
      ...(await Promise.all(content.courses.map((entry) => renderCourseTwin(entry.slug)))),
    ];
    for (const output of outputs) {
      expect(output).not.toMatch(/\]\((?:<)?(?:\.{1,2}\/|\/(?!\/))/u);
    }
  });
});

describe('listing twins', () => {
  it('list the same posts, projects and experiments the home page shows, linking twins', () => {
    const output = renderHomeTwin();
    expect(output).toContain(`Canonical: ${url}/\n`);
    for (const post of content.siteIndex.posts.slice(0, POSTS_PER_PAGE)) {
      expect(output).toContain(`](${twin(post.path)})`);
    }
    for (const entry of [...getFeaturedProjects(), ...getFeaturedExperiments()]) {
      expect(output).toContain(`](${twin(entry.path)})`);
    }
    expect(output).toContain(`](${twin('/projects')})`);
    expect(output).toContain(`](${twin('/experiments')})`);
  });

  it('paginate the writing index and link the neighbouring pages', () => {
    const first = renderWritingIndexTwin(1);
    const second = renderWritingIndexTwin(2);

    expect(first).toContain(`Canonical: ${url}/writing\n`);
    expect(first).toContain(`Next: [page 2](${twin('/writing/page/2')})`);
    expect(first).not.toContain('Previous:');
    expect(second).toContain(`Canonical: ${url}/writing/page/2\n`);
    expect(second).toContain(`Previous: [page 1](${twin('/writing')})`);
  });

  it('list every course, project and experiment', () => {
    for (const course of content.siteIndex.courses) {
      expect(renderCoursesIndexTwin()).toContain(`](${twin(course.path)})`);
    }
    for (const project of content.siteIndex.projects) {
      expect(renderProjectsIndexTwin()).toContain(`](${twin(project.path)})`);
    }
    for (const experiment of experiments) {
      expect(renderExperimentsIndexTwin()).toContain(`](${twin(experiment.path)})`);
    }
  });
});

describe('/llms.txt', () => {
  const output = renderSiteIndex();

  it('follows the llms.txt format: a title, a summary, then sections of links', () => {
    expect(output.startsWith('# Steve Kinney\n\n> ')).toBe(true);
    const headings = output.split('\n').filter((line) => line.startsWith('## '));
    expect(headings).toEqual([
      '## Writing',
      '## Courses',
      '## Projects',
      '## Experiments',
      '## Pages',
      '## Optional',
    ]);
  });

  it('links the twin of every post, course, project and experiment, and the remaining pages', () => {
    const paths = [
      ...content.siteIndex.posts.map((entry) => entry.path),
      ...content.siteIndex.courses.map((entry) => entry.path),
      ...content.siteIndex.projects.map((entry) => entry.path),
      ...experiments.map((entry) => entry.path),
      '/',
      '/writing',
      '/courses',
      '/projects',
      '/experiments',
      '/privacy',
      '/terms',
    ];
    for (const path of paths) expect(output, path).toContain(`](${twin(path)})`);
  });

  it('links each course index and full text file', () => {
    for (const course of content.siteIndex.courses) {
      expect(output).toContain(`](${url}/courses/${course.slug}/llms.txt)`);
      expect(output).toContain(`](${url}/courses/${course.slug}/llms-full.txt)`);
    }
  });
});

describe('/courses/<course>/llms.txt', () => {
  it('stays small and lists every lesson once, as a twin link', () => {
    let listed = 0;
    for (const course of content.siteIndex.courses) {
      const output = renderCourseIndex(course.slug);
      expect(Buffer.byteLength(output), course.slug).toBeLessThan(50_000);

      const lessons = content.lessons.filter((lesson) => lesson.courseSlug === course.slug);
      for (const lesson of lessons) {
        listed++;
        const link = `](${twin(lesson.path)})`;
        expect(output.split(link).length - 1, `${course.slug}/${lesson.slug}`).toBe(1);
      }
    }
    expect(listed).toBe(content.lessons.length);
  });

  it('follows the order of the course contents', () => {
    const course = content.siteIndex.courses.find((entry) => entry.contents?.section.length);
    if (!course?.contents) throw new Error('No course has contents.');
    const output = renderCourseIndex(course.slug);
    const first = course.contents.section[0]?.item[0];
    const second = course.contents.section[0]?.item[1];
    if (!first || !second) throw new Error('The first section needs two lessons.');

    expect(output.indexOf(`[${first.title}]`)).toBeGreaterThan(-1);
    expect(output.indexOf(`[${first.title}]`)).toBeLessThan(output.indexOf(`[${second.title}]`));
  });
});
