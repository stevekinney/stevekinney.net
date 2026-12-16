import { afterEach, describe, expect, it, vi } from 'vitest';

import { getGeneratedContent, getRouteByPath } from '$lib/server/content';
import { buildSitemapEntries } from '$lib/server/sitemap';
import { experiments } from '$lib/experiments/registry';

import { GET } from './+server';

describe('sitemap metadata generation', () => {
  it('includes generated and static routes without duplicating dynamic paths', async () => {
    const response = await GET();
    const xml = await response.text();
    const testingLesson = getRouteByPath('/courses/testing/the-basics');

    expect(xml).toContain('https://stevekinney.com/writing/setup-python');
    expect(xml).toContain('https://stevekinney.com/courses/testing');
    expect(xml).toContain('https://stevekinney.com/courses/testing/the-basics');
    expect(xml).toContain('https://stevekinney.com/projects/weft');
    expect(xml).toContain('<loc>https://stevekinney.com/</loc>');
    expect(xml).not.toContain('[course]');
    expect(xml).not.toContain('[project]');
    expect(xml.match(/https:\/\/stevekinney\.com\/courses\/testing<\/loc>/g)).toHaveLength(1);
    expect(
      xml.match(/https:\/\/stevekinney\.com\/courses\/testing\/the-basics<\/loc>/g),
    ).toHaveLength(1);
    expect(xml.match(/https:\/\/stevekinney\.com\/projects\/weft<\/loc>/g)).toHaveLength(1);

    expect(testingLesson).not.toBeNull();
    expect(testingLesson?.modified).toBeDefined();
    expect(xml).toContain(`<lastmod>${testingLesson?.modified}</lastmod>`);

    expect(xml).not.toContain('<priority>');
    expect(response.headers.get('Content-Type')).toContain('application/xml');
    expect(response.headers.get('ETag')).toMatch(/^W\/"\d+"$/);
    expect(Date.parse(response.headers.get('Last-Modified') ?? '')).not.toBeNaN();
  });

  it('gives every url a lastmod and pads no value', async () => {
    const xml = await (await GET()).text();
    const urls = xml.match(/<url>[\s\S]*?<\/url>/g) ?? [];

    expect(urls.length).toBeGreaterThan(900);
    for (const url of urls) {
      expect(url).toMatch(/<loc>https:\/\/stevekinney\.com[^\s<]*<\/loc>/);
      expect(url).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T[\d:.]+Z<\/lastmod>/);
    }
    expect(xml).not.toMatch(/<(loc|lastmod)>\s|\s<\/(loc|lastmod)>/);
  });

  it('lists every registered experiment, project and the pages that list them', async () => {
    const xml = await (await GET()).text();

    for (const experiment of experiments)
      expect(xml).toContain(`<loc>https://stevekinney.com${experiment.path}</loc>`);
    for (const path of ['/writing', '/courses', '/projects', '/experiments', '/privacy', '/terms'])
      expect(xml).toContain(`<loc>https://stevekinney.com${path}</loc>`);
    expect(xml).not.toContain('/writing/page/');
  });

  describe('with a different clock', () => {
    afterEach(() => vi.useRealTimers());

    it('writes the same sitemap on any day', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const first = await (await GET()).text();
      vi.setSystemTime(new Date('2031-06-15T12:34:56Z'));
      const second = await (await GET()).text();

      expect(second).toBe(first);
    });
  });

  it('dates an index page by its newest child', () => {
    const entries = buildSitemapEntries(
      {
        routes: {
          '/writing/a': {
            path: '/writing/a',
            contentType: 'writing',
            date: '2024-01-01',
            modified: '2024-03-01T00:00:00.000Z',
          },
          '/writing/b': { path: '/writing/b', contentType: 'writing', date: '2024-05-01' },
          '/courses/c': {
            path: '/courses/c',
            contentType: 'course',
            modified: '2024-02-01T00:00:00.000Z',
          },
          '/projects/p': {
            path: '/projects/p',
            contentType: 'project',
            modified: '2024-02-15T00:00:00.000Z',
          },
        },
        pageDates: {
          '/experiments/x': '2024-04-01T00:00:00.000Z',
          '/privacy': '2023-01-01T00:00:00.000Z',
        },
      } as unknown as Parameters<typeof buildSitemapEntries>[0],
      ['/', '/writing', '/courses', '/projects', '/experiments', '/experiments/x', '/privacy'],
    );
    const byPath = Object.fromEntries(entries.map((e) => [e.path, e.lastModified.toISOString()]));

    expect(byPath['/writing']).toBe('2024-05-01T00:00:00.000Z');
    expect(byPath['/courses']).toBe('2024-02-01T00:00:00.000Z');
    expect(byPath['/projects']).toBe('2024-02-15T00:00:00.000Z');
    expect(byPath['/experiments']).toBe('2024-04-01T00:00:00.000Z');
    expect(byPath['/']).toBe('2024-05-01T00:00:00.000Z');
    expect(byPath['/privacy']).toBe('2023-01-01T00:00:00.000Z');
  });

  it('refuses a static page that no one dated', () => {
    expect(() =>
      buildSitemapEntries(
        { routes: {}, pageDates: {} } as unknown as Parameters<typeof buildSitemapEntries>[0],
        ['/orphan'],
      ),
    ).toThrow(/\/orphan/);
  });

  it('dates every project from Git history', () => {
    const projects = Object.values(getGeneratedContent().routes).filter(
      (route) => route.contentType === 'project',
    );

    expect(projects.length).toBeGreaterThan(0);
    for (const project of projects) expect(project.modified).toBeTruthy();
  });
});
