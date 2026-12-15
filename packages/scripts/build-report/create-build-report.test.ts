import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import type { GeneratedContent } from '@stevekinney/utilities/content-types';

import { repositoryRoot } from '../content-paths.ts';

import { createBuildReport } from './create-build-report.ts';
import type { WebsiteOutputInspection } from './inspect-website-output.ts';
import { renderMarkdownReport } from './render-markdown.ts';

const generatedContent = {
  meta: { hash: 'h', sourceFileCount: 10, routeCount: 20, playgroundCount: 3 },
  writing: [{}, {}],
  courses: [{}],
  lessons: [{}, {}, {}],
  prerenderEntries: {
    writing: [{}, {}],
    courses: [{}],
    lessons: [{}, {}, {}],
    projects: [],
  },
} as unknown as GeneratedContent;

const emptyOutput: WebsiteOutputInspection = {
  htmlOutputRoot: null,
  buildHtmlPageCount: 0,
  prerenderedHtmlPageCount: 0,
  largestClientChunk: null,
  largestLazyClientChunk: null,
  mainStylesheet: null,
  largestEnhancementChunk: null,
};

const generatedAt = new Date('2026-01-02T03:04:05.000Z');

describe('createBuildReport', () => {
  test('counts content and tolerates a missing Turbo summary and build output', () => {
    const report = createBuildReport({
      generatedContent,
      latestTurboSummary: { summaryPath: null, summary: null },
      websiteOutput: emptyOutput,
      generatedAt,
    });

    expect(report.generatedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(report.content).toEqual({
      sourceFileCount: 10,
      routeCount: 20,
      playgroundCount: 3,
      writingPostCount: 2,
      courseCount: 1,
      lessonCount: 3,
      prerenderEntryCount: 6,
    });
    expect(report.turbo).toEqual({ summaryPath: null, execution: null, websiteBuild: null });
    expect(report.prerender.buildOutputRoot).toBeNull();
    expect(report.assets.largestClientChunk).toBeNull();
  });

  test('describes sized files in decimal units with repository-relative paths', () => {
    const report = createBuildReport({
      generatedContent,
      latestTurboSummary: {
        summaryPath: path.join(repositoryRoot, '.turbo/runs/a.json'),
        summary: {
          id: 'a',
          execution: { cached: 1, attempted: 2, startTime: 0, endTime: 5 },
          tasks: [
            { taskId: 'other', hash: 'x' },
            {
              taskId: '@stevekinney/website#build',
              hash: 'abc',
              cache: { status: 'HIT', source: 'REMOTE', timeSaved: 99 },
            },
          ],
        },
      },
      websiteOutput: {
        ...emptyOutput,
        largestClientChunk: {
          path: path.join(repositoryRoot, 'applications/website/chunk.js'),
          bytes: 49_500,
          gzipBytes: 1_234_567,
        },
      },
      generatedAt,
    });

    expect(report.assets.largestClientChunk).toEqual({
      path: 'applications/website/chunk.js',
      bytes: 49_500,
      formattedSize: '49.50 kB',
      gzipBytes: 1_234_567,
      formattedGzipSize: '1.23 MB',
    });
    expect(report.turbo.summaryPath).toBe('.turbo/runs/a.json');
    expect(report.turbo.websiteBuild).toEqual({
      hash: 'abc',
      cacheStatus: 'HIT',
      cacheSource: 'REMOTE',
      timeSavedMilliseconds: 99,
    });
  });
});

describe('renderMarkdownReport', () => {
  test('renders unavailable values instead of throwing when inputs are missing', () => {
    const markdown = renderMarkdownReport(
      createBuildReport({
        generatedContent,
        latestTurboSummary: { summaryPath: null, summary: null },
        websiteOutput: emptyOutput,
        generatedAt,
      }),
    );

    expect(markdown).toContain('# Website Build Report');
    expect(markdown).toContain('Summary: Unavailable');
    expect(markdown).toContain('Website build cache: UNKNOWN');
    expect(markdown).toContain('Lessons: 3');
    expect(markdown).toContain('Largest client chunk: Unavailable');
    expect(markdown).not.toContain('## Playgrounds');
  });

  test('renders sizes and the playground section when present', () => {
    const report = createBuildReport({
      generatedContent,
      latestTurboSummary: { summaryPath: null, summary: null },
      websiteOutput: {
        ...emptyOutput,
        mainStylesheet: {
          path: path.join(repositoryRoot, 'a.css'),
          bytes: 12_000,
          gzipBytes: 3_000,
        },
      },
      generatedAt,
    });
    report.playgrounds = {
      documentCount: 4,
      configurationCount: 2,
      cssBytes: 100,
      cssGzipBytes: 50,
    } as NonNullable<typeof report.playgrounds>;
    const markdown = renderMarkdownReport(report);

    expect(markdown).toContain('Main stylesheet: 12.00 kB');
    expect(markdown).toContain('3.00 kB gzip');
    expect(markdown).toContain('## Playgrounds');
    expect(markdown).toContain('Documents: 4');
  });
});
