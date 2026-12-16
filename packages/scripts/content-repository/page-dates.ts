import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';

import { websiteRoutesRoot, repositoryRoot } from '../content-paths.ts';

/**
 * The pages whose source is a route folder rather than a Markdown file, and so have no
 * frontmatter date: each experiment, and every top-level route folder that is a page with no
 * routes beneath it (today privacy and terms). A folder with routes beneath it is an index, which
 * takes the newest date among the pages it lists, as does the home page.
 */
const EXPERIMENTS_FOLDER = 'experiments';

/** Tests and specs change when a page is checked, not when it changes. */
const EXCLUDED_PATHSPECS = [':(exclude,glob)**/*.test.ts', ':(exclude,glob)**/*.spec.ts'] as const;

const git = async (root: string, arguments_: string[]): Promise<string> => {
  const process = Bun.spawn(['git', ...arguments_], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  if (exitCode !== 0) throw new Error(`git ${arguments_.join(' ')} failed: ${error.trim()}`);
  return output.trim();
};

/** The route path and folder of every page that is dated by its own source files. */
export const listDatedPages = async (
  routesRoot: string = websiteRoutesRoot,
): Promise<Array<{ routePath: string; folder: string }>> => {
  const pages: Array<{ routePath: string; folder: string }> = [];
  for (const entry of await readdir(routesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || /^[[(]/.test(entry.name) || entry.name === EXPERIMENTS_FOLDER) {
      continue;
    }
    const folder = path.join(routesRoot, entry.name);
    if (!existsSync(path.join(folder, '+page.svelte'))) continue;
    const children = await readdir(folder, { withFileTypes: true });
    if (children.some((child) => child.isDirectory())) continue;
    pages.push({ routePath: `/${entry.name}`, folder });
  }
  const experimentEntries = await readdir(path.join(routesRoot, EXPERIMENTS_FOLDER), {
    withFileTypes: true,
  });
  for (const entry of experimentEntries) {
    if (!entry.isDirectory() || entry.name.startsWith('[')) continue;
    pages.push({
      routePath: `/${EXPERIMENTS_FOLDER}/${entry.name}`,
      folder: path.join(routesRoot, EXPERIMENTS_FOLDER, entry.name),
    });
  }
  return pages.sort((left, right) => compareByCodeUnit(left.routePath, right.routePath));
};

/**
 * Every path whose history dates a page: each dated page's folder, relative to the repository,
 * without its tests and specs. The content revision that keys the content build's cache follows
 * these paths as well as Markdown and TOML, so a commit or a revert that changes a page's date also
 * changes the key, and Turbo cannot restore dates computed before that commit. A repository with
 * no routes folder (the temporary repositories the content workflow tests build) has none.
 */
export const listDatedPagePathspec = async (
  root: string = repositoryRoot,
  routesRoot: string = websiteRoutesRoot,
): Promise<string[]> => {
  if (!existsSync(routesRoot)) return [];
  const folders = (await listDatedPages(routesRoot)).map(({ folder }) =>
    path.relative(root, folder),
  );
  return folders.length === 0 ? [] : [...folders, ...EXCLUDED_PATHSPECS];
};

/**
 * The date of the last commit that touched each dated page's source, as an ISO timestamp. It
 * reads `HEAD` rather than the content revision, because that revision only follows Markdown and
 * TOML. A page that no commit has touched yet (a new file in a working copy) takes the date of
 * `HEAD`, so the result never depends on the clock or on file modification times.
 */
export const collectPageDates = async (
  root: string = repositoryRoot,
  routesRoot: string = websiteRoutesRoot,
): Promise<Record<string, string>> => {
  const fallback = await git(root, ['log', '-1', '--format=%cI', 'HEAD']);
  const dates: Record<string, string> = {};
  for (const { routePath, folder } of await listDatedPages(routesRoot)) {
    const relative = path.relative(root, folder);
    const committed = await git(root, [
      'log',
      '-1',
      '--format=%cI',
      'HEAD',
      '--',
      relative,
      ...EXCLUDED_PATHSPECS,
    ]);
    dates[routePath] = new Date(committed || fallback).toISOString();
  }
  return dates;
};
