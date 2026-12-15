import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';

import { websiteRoutesRoot, repositoryRoot } from '../content-paths.ts';

/**
 * The pages whose source is a route folder rather than a Markdown file, and so have no
 * frontmatter date: the privacy and terms pages and each experiment. Every other static page is
 * an index that takes the newest date among the pages it lists, or the home page.
 */
const STATIC_PAGE_FOLDERS = ['privacy', 'terms'] as const;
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
  const pages = STATIC_PAGE_FOLDERS.map((name) => ({
    routePath: `/${name}`,
    folder: path.join(routesRoot, name),
  }));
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
