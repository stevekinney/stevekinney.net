import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, test } from 'bun:test';

import { collectPageDates, listDatedPages } from './page-dates.ts';

const roots: string[] = [];

const run = async (root: string, arguments_: string[], date?: string): Promise<void> => {
  const process = Bun.spawn(['git', ...arguments_], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...Bun.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) },
  });
  if ((await process.exited) !== 0) throw new Error(await new Response(process.stderr).text());
};

const commit = async (root: string, message: string, date: string): Promise<void> => {
  await run(root, ['add', '.']);
  await run(root, ['commit', '-qm', message], date);
};

const createRoutes = async (): Promise<{ root: string; routes: string }> => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'page-dates-'));
  roots.push(root);
  await run(root, ['init', '-q']);
  await run(root, ['config', 'user.email', 'tests@example.com']);
  await run(root, ['config', 'user.name', 'Tests']);
  const routes = path.join(root, 'routes');
  for (const folder of ['privacy', 'terms', 'experiments/alpha', 'experiments/[slug]'])
    await mkdir(path.join(routes, folder), { recursive: true });
  return { root, routes };
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe('collectPageDates', () => {
  test('dates each page by the last commit that touched its own source', async () => {
    const { root, routes } = await createRoutes();
    await writeFile(path.join(routes, 'privacy', '+page.svelte'), 'one');
    await writeFile(path.join(routes, 'terms', '+page.svelte'), 'one');
    await writeFile(path.join(routes, 'experiments', 'alpha', '+page.svelte'), 'one');
    await commit(root, 'add', '2024-01-02T10:00:00Z');
    await writeFile(path.join(routes, 'experiments', 'alpha', 'helper.ts'), 'two');
    await commit(root, 'change alpha', '2024-02-03T10:00:00Z');
    await writeFile(path.join(routes, 'experiments', 'alpha', 'helper.test.ts'), 'a test');
    await commit(root, 'test alpha', '2024-03-04T10:00:00Z');

    expect(await collectPageDates(root, routes)).toEqual({
      '/experiments/alpha': '2024-02-03T10:00:00.000Z',
      '/privacy': '2024-01-02T10:00:00.000Z',
      '/terms': '2024-01-02T10:00:00.000Z',
    });
  });

  test('gives an uncommitted page the date of HEAD, never the clock', async () => {
    const { root, routes } = await createRoutes();
    await writeFile(path.join(routes, 'privacy', '+page.svelte'), 'one');
    await commit(root, 'add', '2024-01-02T10:00:00Z');
    await mkdir(path.join(routes, 'experiments', 'beta'));
    await writeFile(path.join(routes, 'experiments', 'beta', '+page.svelte'), 'new');

    const dates = await collectPageDates(root, routes);
    expect(dates['/experiments/beta']).toBe('2024-01-02T10:00:00.000Z');
  });

  test('skips dynamic route folders and finds a new static page without a list', async () => {
    const { routes } = await createRoutes();
    await mkdir(path.join(routes, 'colophon'));
    await mkdir(path.join(routes, 'writing', '[slug]'), { recursive: true });
    for (const page of ['privacy', 'terms', 'colophon', 'writing'])
      await writeFile(path.join(routes, page, '+page.svelte'), 'page');
    const pages = await listDatedPages(routes);
    expect(pages.map((page) => page.routePath)).toEqual([
      '/colophon',
      '/experiments/alpha',
      '/privacy',
      '/terms',
    ]);
  });
});
