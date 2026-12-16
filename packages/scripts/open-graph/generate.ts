import { readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  buildOpenGraphHash,
  type OpenGraphPageInput,
} from '@stevekinney/utilities/open-graph-hash';

import { compareByCodeUnit } from '@stevekinney/utilities/compare-by-code-unit';
import { writeArtifact } from '../build-artifacts.ts';
import type { OpenGraphRenderer } from './render.ts';
import type { OpenGraphRoute } from './routes.ts';

export const OPEN_GRAPH_MANIFEST_FILENAME = 'manifest.json';

export type OpenGraphManifest = {
  /** Digest of the template, fonts, renderer, and settings the images were made with. */
  renderDigest: string;
  /** File extension of every image in the directory, without the dot. */
  extension: string;
  /** Maps a page path to the hash that names its image file. */
  routes: Record<string, string>;
};

export type OpenGraphGenerationOptions = {
  routes: readonly OpenGraphRoute[];
  renderDigest: string;
  outputDirectory: string;
  extension: string;
  render: OpenGraphRenderer;
  /** How many images may be rendering at once. */
  concurrency?: number;
};

export type OpenGraphGenerationMetrics = {
  routes: number;
  images: number;
  rendered: number;
  pruned: number;
};

const defaultConcurrency = (): number => Math.max(2, Math.min(8, os.availableParallelism()));

const listDirectory = async (directory: string): Promise<string[]> => {
  try {
    return await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
};

const runWithConcurrency = async <T>(
  items: readonly T[],
  concurrency: number,
  task: (item: T) => Promise<void>,
): Promise<void> => {
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const item = items[nextIndex];
      nextIndex += 1;
      await task(item);
    }
  };

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker),
  );
};

const describeInput = ({ title, description }: OpenGraphPageInput): string =>
  JSON.stringify([title, description ?? '']);

/**
 * Renders the Open Graph image for every route into a cache directory keyed by
 * content hash, and writes the route-to-hash manifest beside the images.
 *
 * An image whose file already exists is never rendered again, so a run with
 * nothing changed renders nothing. Files no route refers to any more are
 * removed.
 */
export const generateOpenGraphImages = async (
  options: OpenGraphGenerationOptions,
): Promise<OpenGraphGenerationMetrics> => {
  const { routes, renderDigest, outputDirectory, extension, render } = options;
  const manifestRoutes: Record<string, string> = {};
  const inputsByHash = new Map<string, OpenGraphPageInput>();
  const pathsByHash = new Map<string, string[]>();

  for (const route of routes) {
    const hash = buildOpenGraphHash(renderDigest, route);
    const existing = inputsByHash.get(hash);

    if (existing && describeInput(existing) !== describeInput(route)) {
      throw new Error(
        `Open Graph hash collision on ${hash}: ${describeInput(existing)} and ${describeInput(route)}.`,
      );
    }

    inputsByHash.set(hash, { title: route.title, description: route.description });
    manifestRoutes[route.path] = hash;
    pathsByHash.set(hash, [...(pathsByHash.get(hash) ?? []), route.path]);
  }

  const toFilename = (hash: string): string => `${hash}.${extension}`;
  const existingFiles = new Set(await listDirectory(outputDirectory));
  const missing = [...inputsByHash].filter(([hash]) => !existingFiles.has(toFilename(hash)));

  await runWithConcurrency(
    missing,
    options.concurrency ?? defaultConcurrency(),
    async ([hash, input]) => {
      let image: Uint8Array | string;
      try {
        image = await render(input);
      } catch (error) {
        const pages = (pathsByHash.get(hash) ?? []).join(', ');
        throw new Error(
          `Could not render the Open Graph image for ${pages}: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
      await writeArtifact(path.join(outputDirectory, toFilename(hash)), image);
    },
  );

  const currentFiles = new Set([
    OPEN_GRAPH_MANIFEST_FILENAME,
    ...[...inputsByHash.keys()].map(toFilename),
  ]);
  const staleFiles = [...existingFiles].filter((filename) => !currentFiles.has(filename));
  await Promise.all(
    staleFiles.map((filename) =>
      rm(path.join(outputDirectory, filename), { recursive: true, force: true }),
    ),
  );

  const manifest: OpenGraphManifest = {
    renderDigest,
    extension,
    routes: Object.fromEntries(
      Object.entries(manifestRoutes).sort(([left], [right]) => compareByCodeUnit(left, right)),
    ),
  };
  await writeArtifact(
    path.join(outputDirectory, OPEN_GRAPH_MANIFEST_FILENAME),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  return {
    routes: routes.length,
    images: inputsByHash.size,
    rendered: missing.length,
    pruned: staleFiles.length,
  };
};
