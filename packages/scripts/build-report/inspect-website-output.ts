import { gzipSync } from 'node:zlib';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import {
  directoryExists,
  generatedContentEnhancementsDirectory,
  websiteBuildRoot,
  websiteRoot,
  websiteSvelteKitClientRoot,
} from '../content-paths.ts';

import type { SizedFile } from './types.ts';

// The client manifest and the chunks it calls eager or lazy.
/** One chunk in the client build's `.vite/manifest.json`. */
export type ManifestChunk = {
  file: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
};

export type ClientManifest = Record<string, ManifestChunk>;

/**
 * Every client file a page can load up front: the entries (the app shell and
 * each route's node) and everything they import statically, transitively.
 * A chunk reached only through `import()` inside a component is left out, so
 * an experiment can load a heavy editor on demand without every page paying
 * for it.
 */
export const findEagerClientFiles = (manifest: ClientManifest): Set<string> => {
  const eager = new Set<string>();
  const pending = Object.keys(manifest).filter((key) => manifest[key]?.isEntry);
  const visited = new Set<string>();

  while (pending.length > 0) {
    const key = pending.pop();
    if (key === undefined || visited.has(key)) continue;
    visited.add(key);

    const chunk = manifest[key];
    if (!chunk) continue;

    eager.add(chunk.file);
    pending.push(...(chunk.imports ?? []));
  }

  return eager;
};

/**
 * Reads the client manifest SvelteKit's Vite build writes. Returns null only when the build didn't
 * write one (the file is absent). Any other failure, an unreadable file or invalid JSON, throws,
 * so a lazy chunk is never silently held to the up-front limit because the manifest was corrupt.
 */
export const readClientManifest = async (manifestPath: string): Promise<ClientManifest | null> => {
  let contents: string;
  try {
    contents = await readFile(manifestPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error(`Could not read the client manifest at ${manifestPath}: ${String(error)}`, {
      cause: error,
    });
  }

  try {
    return JSON.parse(contents) as ClientManifest;
  } catch (error) {
    throw new Error(`The client manifest at ${manifestPath} is not valid JSON: ${String(error)}`, {
      cause: error,
    });
  }
};

const htmlFileMatcher = (filePath: string): boolean => filePath.endsWith('.html');

const listFilesRecursively = async (directoryPath: string): Promise<string[]> => {
  const entries = await readdir(directoryPath, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.resolve(directoryPath, entry.name);

      if (entry.isDirectory()) {
        return listFilesRecursively(entryPath);
      }

      if (entry.isFile()) {
        return [entryPath];
      }

      return [];
    }),
  );

  return files.flat();
};

/** Whether a directory exists and holds at least one file the matcher accepts. */
export const directoryContainsMatchingFile = async (
  directoryPath: string,
  matcher: (filePath: string) => boolean,
): Promise<boolean> => {
  if (!(await directoryExists(directoryPath))) {
    return false;
  }

  const files = await listFilesRecursively(directoryPath);
  return files.some(matcher);
};

const countFiles = async (
  directoryPath: string,
  matcher: (filePath: string) => boolean,
): Promise<number> => {
  const files = await listFilesRecursively(directoryPath);
  return files.filter(matcher).length;
};

export const countFilesIfDirectoryExists = async (
  directoryPath: string,
  matcher: (filePath: string) => boolean,
): Promise<number> => {
  if (!(await directoryExists(directoryPath))) {
    return 0;
  }

  return countFiles(directoryPath, matcher);
};

/** The largest file by bytes, gzipped once: only the winner is read and compressed. */
const largestFileOf = async (files: string[]): Promise<SizedFile | null> => {
  if (files.length === 0) {
    return null;
  }

  const sizes = await Promise.all(files.map(async (filePath) => (await stat(filePath)).size));
  let largestIndex = 0;
  sizes.forEach((bytes, index) => {
    if (bytes > (sizes[largestIndex] ?? 0)) largestIndex = index;
  });

  const winner = files[largestIndex] as string;
  const gzipBytes = gzipSync(await readFile(winner)).length;
  return { path: winner, bytes: sizes[largestIndex] as number, gzipBytes };
};

export const getLargestFile = async (
  directoryPath: string,
  matcher: (filePath: string) => boolean,
): Promise<SizedFile | null> =>
  largestFileOf((await listFilesRecursively(directoryPath)).filter(matcher));

/**
 * Whether a client file is only ever loaded on demand, through `import()` in a
 * component, according to the build's manifest. Without a manifest, or for a
 * file the manifest doesn't list, the answer is no, so the stricter up-front
 * budget applies.
 */
const createLazyClientFileMatcher = async (): Promise<(filePath: string) => boolean> => {
  const manifest = await readClientManifest(
    path.resolve(websiteSvelteKitClientRoot, '.vite', 'manifest.json'),
  );
  if (!manifest) return () => false;

  const eager = findEagerClientFiles(manifest);
  const listed = new Set(Object.values(manifest).map((chunk) => chunk.file));

  return (filePath) => {
    const file = path.relative(websiteSvelteKitClientRoot, filePath).split(path.sep).join('/');
    return listed.has(file) && !eager.has(file);
  };
};

export type WebsiteOutputInspection = {
  htmlOutputRoot: string | null;
  buildHtmlPageCount: number;
  prerenderedHtmlPageCount: number;
  largestClientChunk: SizedFile | null;
  largestLazyClientChunk: SizedFile | null;
  mainStylesheet: SizedFile | null;
  largestEnhancementChunk: SizedFile | null;
};

/**
 * Inspects the website's build output directories: counts HTML pages in the
 * selected adapter output, counts SvelteKit prerendered pages, and returns
 * the largest client JS chunk and main CSS stylesheet for the build report.
 */
export const inspectWebsiteOutput = async (): Promise<WebsiteOutputInspection> => {
  // Each tree is walked once; every figure below is a filter over that one listing.
  const buildFiles = (await directoryExists(websiteBuildRoot))
    ? (await listFilesRecursively(websiteBuildRoot)).filter(htmlFileMatcher)
    : [];
  const htmlOutputRoot = buildFiles.length > 0 ? websiteBuildRoot : null;
  const prerenderedHtmlPageCount = await countFilesIfDirectoryExists(
    path.resolve(websiteRoot, '.svelte-kit', 'output', 'prerendered', 'pages'),
    htmlFileMatcher,
  );

  const immutableRoot = path.resolve(websiteSvelteKitClientRoot, '_app', 'immutable');
  const immutableFiles = (await directoryExists(immutableRoot))
    ? await listFilesRecursively(immutableRoot)
    : [];
  const isLazyClientFile = await createLazyClientFileMatcher();
  const assetsPrefix = path.join(immutableRoot, 'assets') + path.sep;
  const clientScripts = immutableFiles.filter((filePath) => filePath.endsWith('.js'));

  const enhancementFiles = (await directoryExists(generatedContentEnhancementsDirectory))
    ? (await listFilesRecursively(generatedContentEnhancementsDirectory)).filter((filePath) =>
        filePath.endsWith('.js'),
      )
    : [];

  const [largestClientChunk, largestLazyClientChunk, mainStylesheet, largestEnhancementChunk] =
    await Promise.all([
      largestFileOf(clientScripts.filter((filePath) => !isLazyClientFile(filePath))),
      largestFileOf(clientScripts.filter(isLazyClientFile)),
      largestFileOf(
        immutableFiles.filter(
          (filePath) => filePath.startsWith(assetsPrefix) && filePath.endsWith('.css'),
        ),
      ),
      largestFileOf(enhancementFiles),
    ]);

  return {
    htmlOutputRoot,
    buildHtmlPageCount: buildFiles.length,
    prerenderedHtmlPageCount,
    largestClientChunk,
    largestLazyClientChunk,
    mainStylesheet,
    largestEnhancementChunk,
  };
};
