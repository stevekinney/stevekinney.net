import { describe, expect, it } from 'vitest';

import {
  courseFullTextPath,
  courseIndexPath,
  courseSlugForPage,
  describedByPath,
  markdownTwinPath,
  normalizePagePath,
  pagePathForTwin,
} from '@stevekinney/utilities/agent-text-paths';

describe('markdownTwinPath', () => {
  it('appends .md to the page path', () => {
    expect(markdownTwinPath('/writing/agent-loops')).toBe('/writing/agent-loops.md');
    expect(markdownTwinPath('/courses/testing/the-basics')).toBe('/courses/testing/the-basics.md');
    expect(markdownTwinPath('/writing/page/2')).toBe('/writing/page/2.md');
  });

  it('gives the home page /index.md', () => {
    expect(markdownTwinPath('/')).toBe('/index.md');
    expect(markdownTwinPath('')).toBe('/index.md');
  });

  it('ignores trailing slashes, queries and fragments', () => {
    expect(markdownTwinPath('/privacy/')).toBe('/privacy.md');
    expect(markdownTwinPath('/privacy?a=1#b')).toBe('/privacy.md');
  });
});

describe('pagePathForTwin', () => {
  it('inverts markdownTwinPath', () => {
    for (const page of ['/', '/writing/x', '/courses/a/b', '/experiments']) {
      expect(pagePathForTwin(markdownTwinPath(page))).toBe(page);
    }
  });

  it('returns null for anything that is not a twin', () => {
    expect(pagePathForTwin('/llms.txt')).toBeNull();
    expect(pagePathForTwin('/.md')).toBeNull();
  });
});

describe('describedByPath', () => {
  it('points course and lesson pages at their course index', () => {
    expect(describedByPath('/courses/testing')).toBe('/courses/testing/llms.txt');
    expect(describedByPath('/courses/testing/the-basics')).toBe('/courses/testing/llms.txt');
    expect(courseIndexPath('testing')).toBe('/courses/testing/llms.txt');
    expect(courseFullTextPath('testing')).toBe('/courses/testing/llms-full.txt');
  });

  it('points every other page at the site index', () => {
    for (const page of ['/', '/writing/x', '/courses', '/projects/weft', '/experiments/a']) {
      expect(describedByPath(page)).toBe('/llms.txt');
    }
  });
});

describe('courseSlugForPage and normalizePagePath', () => {
  it('finds the course only for course and lesson pages', () => {
    expect(courseSlugForPage('/courses/x/')).toBe('x');
    expect(courseSlugForPage('/courses')).toBeNull();
    expect(courseSlugForPage('/writing/x')).toBeNull();
  });

  it('normalizes page paths', () => {
    expect(normalizePagePath('/a/b/')).toBe('/a/b');
    expect(normalizePagePath('a')).toBe('/a');
    expect(normalizePagePath('///')).toBe('/');
  });
});
