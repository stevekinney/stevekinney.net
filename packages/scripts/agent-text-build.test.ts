import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { findBuiltPages, pagePathForHtmlFile, writeMissingTwins } from './agent-text-build.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const page = (title: string): string =>
  `<html><head><title>${title}</title><meta name="description" content="About ${title}."></head><body><main><h1>${title}</h1><p>Body of ${title}.</p></main></body></html>`;

const createBuild = async (files: Record<string, string>): Promise<string> => {
  const buildRoot = await mkdtemp(path.join(tmpdir(), 'agent-text-'));
  directories.push(buildRoot);
  for (const [file, contents] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(buildRoot, file)), { recursive: true });
    await writeFile(path.join(buildRoot, file), contents);
  }
  return buildRoot;
};

test('maps built HTML files to the paths they answer at', () => {
  expect(pagePathForHtmlFile('index.html')).toBe('/');
  expect(pagePathForHtmlFile('writing.html')).toBe('/writing');
  expect(pagePathForHtmlFile('writing/page/2.html')).toBe('/writing/page/2');
  expect(pagePathForHtmlFile('courses/x/index.html')).toBe('/courses/x');
});

test('finds real pages and skips the 404 page, redirect stubs and playground documents', async () => {
  const buildRoot = await createBuild({
    'index.html': page('Home'),
    'privacy.html': page('Privacy'),
    '404.html': page('Not found'),
    'old.html': '<html><head><meta http-equiv="refresh" content="0; url=/new"></head></html>',
    'generated/playgrounds/abc.html': '<html><body>example</body></html>',
  });

  expect((await findBuiltPages(buildRoot)).map((entry) => entry.pagePath)).toEqual([
    '/',
    '/privacy',
  ]);
});

test('writes a twin only for the pages that have none', async () => {
  const buildRoot = await createBuild({
    'index.html': page('Home'),
    'index.md': 'existing home twin',
    'privacy.html': page('Privacy'),
    'experiments/model-calculator.html': page('Model Calculator'),
  });

  const written = await writeMissingTwins(buildRoot);

  expect(written).toEqual(['/experiments/model-calculator', '/privacy']);
  expect(await readFile(path.join(buildRoot, 'index.md'), 'utf8')).toBe('existing home twin');
  expect(await readFile(path.join(buildRoot, 'privacy.md'), 'utf8')).toBe(
    '# Privacy\n\n> About Privacy.\n\nCanonical: https://stevekinney.com/privacy\n\nBody of Privacy.\n',
  );
  expect(await Bun.file(path.join(buildRoot, 'experiments/model-calculator.md')).exists()).toBe(
    true,
  );
});

test('fails loudly when the build holds no pages, or a page has no main', async () => {
  await expect(writeMissingTwins(await createBuild({ '404.html': page('x') }))).rejects.toThrow(
    'No built HTML pages',
  );
  await expect(
    writeMissingTwins(await createBuild({ 'bare.html': '<html><body>x</body></html>' })),
  ).rejects.toThrow('no <main>');
});
