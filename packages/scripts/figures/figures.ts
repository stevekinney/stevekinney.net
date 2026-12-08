#!/usr/bin/env bun
/**
 * Drafts, builds and verifies the course figures drawn from the sources in `sources/`.
 *
 *   bun run figures:check delivery-loop-one-pass    draft it in tmp/figures and check its layout
 *   bun run figures:build delivery-loop-one-pass    write the SVG where its lesson links to it
 *   bun run figures:verify                          prove every source rebuilds its published file
 *
 * A source at `sources/<course>/<id>.figure.xml` builds `courses/<course>/assets/<id>.svg`, which
 * is also the figure's key in `image-manifest.json`. `README.md` beside this file has the rest.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestOf, matchesManifestHash, readImageManifest } from '../image-sources.ts';

const FIGURES_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(FIGURES_DIRECTORY, '..', '..', '..');
const SOURCES_DIRECTORY = path.join(FIGURES_DIRECTORY, 'sources');
const BUILDER_PATH = path.join(FIGURES_DIRECTORY, 'build-figure.py');
const CHECKER_PATH = path.join(FIGURES_DIRECTORY, 'check-figures.ts');
const DRAFT_DIRECTORY = path.join(REPOSITORY_ROOT, 'tmp', 'figures');
const MANIFEST_PATH = path.join(REPOSITORY_ROOT, 'image-manifest.json');
const SOURCE_EXTENSION = '.figure.xml';
/** The builder's exit code when the fonts it measures text with are not installed. */
const MISSING_FONTS_EXIT_CODE = 3;

const USAGE = `usage:
  bun run figures:check <figure id or source path>...
  bun run figures:build <figure id>...
  bun run figures:verify [figure id]...`;

/** A failure the person running the command can act on. Printed without a stack trace. */
class FigureCommandError extends Error {}

/** Nothing can be built on this machine (no uv, or no fonts), so trying the next figure is no use. */
class CannotBuildHereError extends FigureCommandError {}

type Figure = {
  id: string;
  sourcePath: string;
  /** Null for a source outside `sources/`. It belongs to no course, so it can only be drafted. */
  course: string | null;
};

type PublishedFigure = Figure & { course: string };

/** The built file's path from the repository root, which is also its key in the manifest. */
const publishedPathOf = (figure: PublishedFigure): string =>
  `courses/${figure.course}/assets/${figure.id}.svg`;

const draftPathOf = (figure: Figure): string => path.join(DRAFT_DIRECTORY, `${figure.id}.svg`);

const listFigures = async (): Promise<PublishedFigure[]> => {
  const figures: PublishedFigure[] = [];
  for (const entry of await readdir(SOURCES_DIRECTORY, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of await readdir(path.join(SOURCES_DIRECTORY, entry.name))) {
      if (!file.endsWith(SOURCE_EXTENSION)) continue;
      figures.push({
        id: file.slice(0, -SOURCE_EXTENSION.length),
        course: entry.name,
        sourcePath: path.join(SOURCES_DIRECTORY, entry.name, file),
      });
    }
  }
  return figures.sort((first, second) => first.id.localeCompare(second.id));
};

/** Turns each argument into a figure: a figure id, or a path to any source file. */
const resolveFigures = async (names: string[]): Promise<Figure[]> => {
  if (names.length === 0) throw new FigureCommandError(USAGE);
  const known = await listFigures();
  return names.map((name) => {
    if (name.endsWith(SOURCE_EXTENSION)) {
      const sourcePath = path.resolve(name);
      if (!existsSync(sourcePath)) throw new FigureCommandError(`There is no file at ${name}.`);
      return (
        known.find((figure) => figure.sourcePath === sourcePath) ?? {
          id: path.basename(sourcePath).slice(0, -SOURCE_EXTENSION.length),
          course: null,
          sourcePath,
        }
      );
    }
    const matches = known.filter((figure) => figure.id === name);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      const courses = matches.map((figure) => figure.course).join(', ');
      throw new FigureCommandError(`${name} is a figure in more than one course: ${courses}.`);
    }
    throw new FigureCommandError(
      `There is no figure source named ${name}${SOURCE_EXTENSION} under ${path.relative(REPOSITORY_ROOT, SOURCES_DIRECTORY)}.`,
    );
  });
};

const requireCourse = (figure: Figure): PublishedFigure => {
  if (figure.course === null) {
    throw new FigureCommandError(
      `${path.relative(REPOSITORY_ROOT, figure.sourcePath)} is outside ${path.relative(REPOSITORY_ROOT, SOURCES_DIRECTORY)}/<course>, so it belongs to no course. Only figures:check can draw it.`,
    );
  }
  return { ...figure, course: figure.course };
};

/** Runs the Python builder on one source and returns what it printed. */
const buildFigure = (figure: Figure, outputPath: string): string => {
  const result = spawnSync('uv', ['run', '--script', BUILDER_PATH, figure.sourcePath, outputPath], {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
  });
  if (result.error) {
    throw new CannotBuildHereError(
      `Could not run uv (${result.error.message}). The builder is a Python script that uv runs with the right Pillow: https://docs.astral.sh/uv/`,
    );
  }
  if (result.status !== 0) {
    const output = `${result.stdout}${result.stderr}`.trim();
    if (result.status === MISSING_FONTS_EXIT_CODE) throw new CannotBuildHereError(output);
    throw new FigureCommandError(`${figure.id}: ${output}`);
  }
  return result.stdout;
};

/** The description the builder wrote into the SVG, which is the figure's alt text. */
const descriptionOf = (svg: string): string => {
  const match = svg.match(/<desc id="figure-description">([\s\S]*?)<\/desc>/);
  if (!match) throw new FigureCommandError('The built SVG has no description.');
  return match[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&');
};

/** The alt text of every Markdown image in a course that shows an SVG from `assets/`, by id. */
const lessonAltTexts = async (course: string): Promise<Map<string, string[]>> => {
  const courseDirectory = path.join(REPOSITORY_ROOT, 'courses', course);
  const altTexts = new Map<string, string[]>();
  if (!existsSync(courseDirectory)) return altTexts;
  for (const file of await readdir(courseDirectory, { recursive: true })) {
    if (!file.endsWith('.md')) continue;
    const markdown = await readFile(path.join(courseDirectory, file), 'utf8');
    for (const [, altText, id] of markdown.matchAll(/!\[([^\]]*)\]\(assets\/([^)\s]+)\.svg\)/g)) {
      altTexts.set(id, [...(altTexts.get(id) ?? []), altText]);
    }
  }
  return altTexts;
};

const check = async (names: string[]): Promise<void> => {
  const figures = await resolveFigures(names);
  await mkdir(DRAFT_DIRECTORY, { recursive: true });
  for (const figure of figures) process.stdout.write(buildFigure(figure, draftPathOf(figure)));
  const result = spawnSync(
    'node',
    [CHECKER_PATH, '--output-directory', DRAFT_DIRECTORY, ...figures.map(draftPathOf)],
    { cwd: REPOSITORY_ROOT, stdio: 'inherit' },
  );
  if (result.error) throw new FigureCommandError(`Could not run node (${result.error.message}).`);
  console.log(
    `The drafts, their PNGs and their reports are in ${path.relative(REPOSITORY_ROOT, DRAFT_DIRECTORY)}.`,
  );
  process.exit(result.status ?? 1);
};

const build = async (names: string[]): Promise<void> => {
  const figures = (await resolveFigures(names)).map(requireCourse);
  for (const figure of figures) {
    const publishedPath = publishedPathOf(figure);
    const outputPath = path.join(REPOSITORY_ROOT, publishedPath);
    await mkdir(path.dirname(outputPath), { recursive: true });
    process.stdout.write(buildFigure(figure, outputPath));
    const description = descriptionOf(await readFile(outputPath, 'utf8'));
    console.log(`Wrote ${publishedPath}. Its line in the lesson:`);
    console.log(`![${description}](assets/${figure.id}.svg)\n`);
  }
  console.log(
    'Run `bun images:sync` to upload a new or changed figure and update image-manifest.json.',
  );
};

const verify = async (names: string[]): Promise<void> => {
  const figures =
    names.length > 0 ? (await resolveFigures(names)).map(requireCourse) : await listFigures();
  const manifest = await readImageManifest(MANIFEST_PATH);
  const altTextsByCourse = new Map<string, Map<string, string[]>>();
  const problems: string[] = [];
  await mkdir(DRAFT_DIRECTORY, { recursive: true });

  for (const figure of figures) {
    const publishedPath = publishedPathOf(figure);
    const draftPath = draftPathOf(figure);
    try {
      buildFigure(figure, draftPath);
    } catch (error) {
      if (!(error instanceof FigureCommandError) || error instanceof CannotBuildHereError)
        throw error;
      problems.push(error.message);
      continue;
    }
    const bytes = await readFile(draftPath);
    const entry = manifest.images[publishedPath];
    if (!entry) {
      problems.push(`${figure.id}: ${publishedPath} is not in image-manifest.json.`);
    } else if (!matchesManifestHash(bytes, entry)) {
      problems.push(
        `${figure.id}: its source builds a file with the hash ${digestOf(bytes).slice(0, 16)}, and the published file's hash is ${entry.hash}.`,
      );
    }
    if (!altTextsByCourse.has(figure.course)) {
      altTextsByCourse.set(figure.course, await lessonAltTexts(figure.course));
    }
    const altTexts = altTextsByCourse.get(figure.course)?.get(figure.id) ?? [];
    if (altTexts.length === 0) {
      problems.push(`${figure.id}: no lesson in courses/${figure.course} shows it.`);
    } else if (altTexts.some((altText) => altText !== descriptionOf(bytes.toString('utf8')))) {
      problems.push(`${figure.id}: its <alt> is not the alt text its lesson gives it.`);
    }
  }

  if (problems.length > 0) {
    console.error(`Checked ${figures.length} figure(s) and found ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `Verified ${figures.length} figure(s): each source rebuilds its published file byte for byte, and each description is the alt text in its lesson.`,
  );
};

const COMMANDS: Record<string, (names: string[]) => Promise<void>> = { build, check, verify };

try {
  const [commandName, ...names] = process.argv.slice(2);
  const command = COMMANDS[commandName ?? ''];
  if (!command) throw new FigureCommandError(USAGE);
  await command(names);
  process.exit(0);
} catch (error) {
  if (!(error instanceof FigureCommandError)) throw error;
  console.error(error.message);
  process.exit(1);
}
