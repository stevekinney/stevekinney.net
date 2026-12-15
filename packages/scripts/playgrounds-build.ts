#!/usr/bin/env bun
import { readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { compile, optimize } from '@tailwindcss/node';
import { z } from 'zod';

import {
  PLAYGROUND_URL_PREFIX,
  playgroundResponseHeaders,
} from '@stevekinney/utilities/tailwind-playground-policy';
import type {
  PlaygroundDefinition,
  PlaygroundManifest,
} from '@stevekinney/utilities/tailwind-playground-types';
import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';
import { hashArtifact, writeArtifact } from './build-artifacts.ts';
import { generatedContentDirectory, repositoryRoot } from './content-paths.ts';

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const definitionSchema = z.object({
  sourcePath: z.string(),
  ordinal: z.number().int().nonnegative(),
  line: z.number().int().positive(),
  sourceFingerprint: z.string(),
  html: z.string(),
  htmlAttributes: z.record(z.string(), z.string()),
  bodyAttributes: z.record(z.string(), z.string()),
  candidates: z.array(z.string()),
  height: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  theme: z.enum(['light', 'dark', 'system']),
  title: z.string(),
  css: z.string(),
  cssName: z.string().optional(),
  cssAnchor: z.string().optional(),
});

const escapeAttribute = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const attributes = (values: Record<string, string>): string =>
  Object.entries(values)
    .sort(([left], [right]) => compareByCodeUnit(left, right))
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join('');

/** Render the validated source without compiling teaching HTML through Svelte. */
export const renderPlaygroundDocument = (
  example: PlaygroundDefinition,
  stylesheetUrl: string,
): string => {
  const rootAttributes = { lang: 'en', ...example.htmlAttributes };
  const head = [
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeAttribute(example.title)}</title>`,
    `<link rel="stylesheet" href="${escapeAttribute(stylesheetUrl)}"></head>`,
  ].join('');
  const body = `<body${attributes(example.bodyAttributes)}>${example.html}</body>`;
  return `<!doctype html>\n<html${attributes(rootAttributes)}>${head}${body}</html>\n`;
};

export type PlaygroundBuildMetrics = {
  compilations: number;
  writes: number;
  configurationCount: number;
  documentCount: number;
  cssBytes: number;
  cssGzipBytes: number;
  durationMilliseconds: number;
};

type BuildOptions = {
  outputDirectory: string;
  baseStylesheetPath?: string;
  retainPreviousAssets?: boolean;
};

/**
 * Compile one stylesheet per configuration from its candidate list. Nothing is scanned from disk:
 * the base stylesheet turns source detection off, and the examples' classes are handed over
 * directly.
 */
const compileStylesheet = async (
  baseStylesheetPath: string,
  css: string,
  candidates: string[],
): Promise<string> => {
  const compiler = await compile(`@import ${JSON.stringify(baseStylesheetPath)};\n${css}\n`, {
    base: path.dirname(baseStylesheetPath),
    onDependency: () => {},
  });
  return optimize(compiler.build(candidates), { minify: true }).code;
};

/**
 * Compile every configuration, then publish a complete manifest last. Compiling all of them takes
 * a fraction of a second, so there is no compiler cache: an artifact is rewritten only when its
 * bytes differ, which also repairs a missing or damaged file.
 */
export const buildPlaygrounds = async (
  examples: PlaygroundDefinition[],
  options: BuildOptions,
): Promise<{ manifest: PlaygroundManifest; metrics: PlaygroundBuildMetrics }> => {
  const started = performance.now();
  const baseStylesheetPath =
    options.baseStylesheetPath ?? path.join(scriptsDirectory, 'tailwind-playground.css');
  const metrics: PlaygroundBuildMetrics = {
    compilations: 0,
    writes: 0,
    configurationCount: 0,
    documentCount: examples.length,
    cssBytes: 0,
    cssGzipBytes: 0,
    durationMilliseconds: 0,
  };
  const groups = new Map<string, { css: string; candidates: Set<string> }>();
  for (const example of examples) {
    const key = hashArtifact(example.css);
    let group = groups.get(key);
    if (!group) {
      group = { css: example.css, candidates: new Set() };
      groups.set(key, group);
    }
    for (const candidate of example.candidates) group.candidates.add(candidate);
  }
  const stylesheets = new Map<string, string>();
  const files: Record<string, string> = {};
  for (const [configuration, group] of [...groups.entries()].sort(([left], [right]) =>
    compareByCodeUnit(left, right),
  )) {
    let css: string;
    try {
      css = await compileStylesheet(baseStylesheetPath, group.css, [...group.candidates].sort());
    } catch (error) {
      throw new Error(
        `Tailwind configuration ${configuration} failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    const digest = hashArtifact(css);
    const filename = `${digest}.css`;
    metrics.compilations += 1;
    if (await writeArtifact(path.join(options.outputDirectory, filename), css)) metrics.writes += 1;
    stylesheets.set(configuration, filename);
    files[filename] = digest;
  }
  const manifest: PlaygroundManifest = {
    version: 1,
    examples: [],
    files: {},
    configurationCount: groups.size,
  };
  for (const example of examples) {
    const stylesheet = stylesheets.get(hashArtifact(example.css));
    if (!stylesheet)
      throw new Error(`Missing compiled stylesheet for ${example.sourcePath}:${example.line}`);
    const cssSrc = `${PLAYGROUND_URL_PREFIX}${stylesheet}`;
    const html = renderPlaygroundDocument(example, cssSrc);
    const digest = hashArtifact(html);
    const identity = hashArtifact(`${JSON.stringify(playgroundResponseHeaders(true))}\0${html}`);
    const filename = `${identity}.html`;
    if (await writeArtifact(path.join(options.outputDirectory, filename), html))
      metrics.writes += 1;
    files[filename] = digest;
    manifest.examples.push({
      sourcePath: example.sourcePath,
      ordinal: example.ordinal,
      sourceFingerprint: example.sourceFingerprint,
      height: example.height,
      theme: example.theme,
      title: example.title,
      ...(example.cssAnchor ? { cssAnchor: example.cssAnchor } : {}),
      src: `${PLAYGROUND_URL_PREFIX}${filename}`,
      cssSrc,
      ...(hasDarkStyles(example) ? { hasDarkStyles: true as const } : {}),
    });
  }
  manifest.examples.sort(
    (left, right) =>
      compareByCodeUnit(left.sourcePath, right.sourcePath) || left.ordinal - right.ordinal,
  );
  manifest.files = Object.fromEntries(
    Object.entries(files).sort(([left], [right]) => compareByCodeUnit(left, right)),
  );
  if (
    await writeArtifact(
      path.join(options.outputDirectory, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    )
  )
    metrics.writes += 1;
  if (!options.retainPreviousAssets) {
    for (const filename of await readdir(options.outputDirectory)) {
      if (/^[a-f0-9]{64}\.(html|css)$/.test(filename) && !(filename in manifest.files)) {
        await rm(path.join(options.outputDirectory, filename));
      }
    }
  }
  for (const filename of Object.keys(manifest.files).filter((filename) =>
    filename.endsWith('.css'),
  )) {
    const bytes = await readFile(path.join(options.outputDirectory, filename));
    metrics.cssBytes += bytes.byteLength;
    metrics.cssGzipBytes += gzipSync(bytes).byteLength;
  }
  metrics.configurationCount = groups.size;
  metrics.durationMilliseconds = performance.now() - started;
  return { manifest, metrics };
};

/**
 * True when an example uses Tailwind's `dark:` variant as the media query the frame's color scheme
 * controls. An example that redefines the variant (to a class or attribute, say) is left out:
 * switching the frame's color scheme would not reach it.
 */
export function hasDarkStyles(example: Pick<PlaygroundDefinition, 'candidates' | 'css'>): boolean {
  return (
    example.candidates.some((candidate) => /(?:^|:)dark:/.test(candidate)) &&
    !/@custom-variant\s+dark\b/.test(example.css)
  );
}

if (import.meta.main) {
  const inputPath = path.join(generatedContentDirectory, 'playground-inputs.json');
  const input = z
    .object({ version: z.literal(1), examples: z.array(definitionSchema) })
    .parse(JSON.parse(await readFile(inputPath, 'utf8')));
  const { metrics } = await buildPlaygrounds(input.examples, {
    outputDirectory: path.join(generatedContentDirectory, 'playgrounds'),
    retainPreviousAssets: process.argv.includes('--development'),
  });
  await writeArtifact(
    path.join(repositoryRoot, 'tmp', 'build-report', 'playground-build-metrics.json'),
    `${JSON.stringify(metrics, null, 2)}\n`,
  );
  console.log(
    `Playgrounds: ${metrics.documentCount} examples, ${metrics.configurationCount} configurations, ${metrics.compilations} compilations, ${metrics.writes} artifact writes (${Math.round(metrics.durationMilliseconds)}ms).`,
  );
}
