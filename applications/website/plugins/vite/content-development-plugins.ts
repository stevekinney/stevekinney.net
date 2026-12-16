import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, PluginOption } from 'vite';

import {
  PLAYGROUND_URL_PREFIX,
  playgroundResponseHeaders,
} from '@stevekinney/utilities/tailwind-playground-policy';
import type { PlaygroundManifest } from '@stevekinney/utilities/tailwind-playground-types';
import { regenerateGeneratedContent } from './regenerate-generated-content.ts';
import { serveStaticDirectory } from './serve-static-directory.ts';

const IMAGE_ASSET_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
};

const GENERATED_ASSET_MIME_TYPES: Record<string, string> = {
  ...IMAGE_ASSET_MIME_TYPES,
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

const PLAYGROUND_ASSET_MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

/** Every path the development plugins read, watch, spawn or serve. */
export type ContentDevelopmentPaths = {
  contentDirectories: string[];
  contentAssetPathPrefixes: string[];
  additionalDependencies: string[];
  existenceDependencies: string[];
  enhancementSourceDirectories: string[];
  contentDependencyPaths: string[];
  enhancementDependencyPaths: string[];
  playgroundDependencyPaths: string[];
  openGraphDependencyPaths: string[];
  sharedBuildDependencyPaths: string[];
  contentBuildScriptPath: string;
  playgroundsBuildScriptPath: string;
  openGraphBuildScriptPath: string;
  contentEnhancementsBuildScriptPath: string;
  workingDirectory: string;
  generatedEnhancementsDirectory: string;
  generatedEnhancementsUrlPrefix: string;
  generatedPlaygroundsDirectory: string;
  playgroundManifestPath: string;
  /** Holds `manifest.json` and one `<hash>.<extension>` image per distinct Open Graph card. */
  generatedOpenGraphDirectory: string;
  /** The sidecar the enhancement build writes; its contents are the bundle's `?v=` value. */
  /** `.build-metadata.json`: its `hash` is the bundle's build hash. */
  contentEnhancementsMetadataPath: string;
};

/** Derives every path from the repository root, so the factory needs no other configuration. */
export const contentDevelopmentPaths = (workspaceRoot: string): ContentDevelopmentPaths => {
  const scripts = path.resolve(workspaceRoot, 'packages', 'scripts');
  const utilities = path.resolve(workspaceRoot, 'packages', 'utilities');
  const website = path.resolve(workspaceRoot, 'applications', 'website');
  const generated = path.join(website, '.generated');
  const contentBuildScriptPath = path.join(scripts, 'content-build.ts');
  const playgroundsBuildScriptPath = path.join(scripts, 'playgrounds-build.ts');
  const openGraphBuildScriptPath = path.join(scripts, 'open-graph-build.ts');
  const contentEnhancementsBuildScriptPath = path.join(scripts, 'content-enhancements-build.ts');
  const generatedEnhancementsDirectory = path.join(generated, 'content-enhancements');
  const generatedPlaygroundsDirectory = path.join(generated, 'playgrounds');

  return {
    contentDirectories: ['writing', 'courses', 'projects'].map((directory) =>
      path.resolve(workspaceRoot, directory),
    ),
    contentAssetPathPrefixes: ['/courses/', '/projects/', '/writing/'],
    // Anything here rebuilds content and playgrounds, but not the Open Graph images or the bundle.
    additionalDependencies: [
      path.join(workspaceRoot, 'packages', 'markdown', 'src'),
      path.join(workspaceRoot, 'image-manifest.json'),
    ],
    // The content build only checks that a linked static file exists, so editing one is a no-op.
    existenceDependencies: [
      path.join(website, 'static'),
      // Each page here is dated by its last commit (`pageDates`), so editing one changes nothing
      // until it is committed; adding or removing one adds or removes a date. Mirrors the
      // `@stevekinney/scripts#content:build` inputs in `turbo.json`.
      path.join(website, 'src', 'routes', 'experiments'),
      path.join(website, 'src', 'routes', 'privacy'),
      path.join(website, 'src', 'routes', 'terms'),
    ],
    enhancementSourceDirectories: [
      path.resolve(workspaceRoot, 'packages', 'content-enhancements', 'src'),
    ],
    contentDependencyPaths: [
      contentBuildScriptPath,
      path.join(scripts, 'content-repository'),
      path.join(utilities, 'content-types.ts'),
      path.join(utilities, 'frontmatter.ts'),
      path.join(utilities, 'routes.ts'),
      path.join(utilities, 'write-formatted-json.ts'),
      path.join(utilities, 'tailwind-playground.ts'),
      path.join(utilities, 'tailwind-playground-metadata.ts'),
      path.join(utilities, 'tailwind-playground-types.ts'),
      path.resolve(workspaceRoot, 'packages', 'markdown', 'src', 'remark-tailwind-playground.ts'),
    ],
    enhancementDependencyPaths: [
      contentEnhancementsBuildScriptPath,
      path.join(scripts, 'content-enhancement-build-hash.ts'),
    ],
    playgroundDependencyPaths: [
      playgroundsBuildScriptPath,
      path.join(scripts, 'tailwind-playground.css'),
      path.join(utilities, 'tailwind-playground-policy.ts'),
    ],
    // Mirrors the `open-graph:build` inputs in `turbo.json`.
    openGraphDependencyPaths: [
      openGraphBuildScriptPath,
      path.join(scripts, 'open-graph'),
      path.join(utilities, 'open-graph-hash.ts'),
      path.join(utilities, 'metadata.ts'),
      path.join(utilities, 'index-pages.ts'),
      path.join(utilities, 'pagination.ts'),
    ],
    sharedBuildDependencyPaths: [
      path.join(scripts, 'build-artifacts.ts'),
      path.join(scripts, 'content-paths.ts'),
      path.resolve(workspaceRoot, 'bun.lock'),
    ],
    contentBuildScriptPath,
    playgroundsBuildScriptPath,
    openGraphBuildScriptPath,
    contentEnhancementsBuildScriptPath,
    workingDirectory: website,
    generatedEnhancementsDirectory,
    generatedEnhancementsUrlPrefix: '/generated/content-enhancements/',
    generatedPlaygroundsDirectory,
    playgroundManifestPath: path.join(generatedPlaygroundsDirectory, 'manifest.json'),
    generatedOpenGraphDirectory: path.join(generated, 'open-graph'),
    contentEnhancementsMetadataPath: path.join(
      generatedEnhancementsDirectory,
      '.build-metadata.json',
    ),
  };
};

type ContentDevelopmentPluginsOptions = {
  workspaceRoot: string;
  /** Replaces individual derived paths; tests point these at a temporary directory. */
  paths?: Partial<ContentDevelopmentPaths>;
  /**
   * Whether this is `vite build` of the website itself, where a missing enhancement build hash is
   * an error. Vitest, Storybook and `vite dev` also load the config and do not need the bundle.
   */
  isProductionBuild?: boolean;
  debounceMs?: number;
};

type OpenGraphManifest = {
  extension: string;
  routes: Record<string, string>;
};

const OPEN_GRAPH_IMAGE_MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

const openGraphHashPattern = /^[a-f0-9]{16}$/;

const playgroundFilePattern = /^[a-f0-9]{64}\.(?:css|html)$/;
const digestPattern = /^[a-f0-9]{64}$/;

const BUILD_HASH_MODULE_ID = 'virtual:content-enhancements-build-hash';
const RESOLVED_BUILD_HASH_MODULE_ID = `\0${BUILD_HASH_MODULE_ID}`;

const hashContent = (content: Uint8Array): string =>
  createHash('sha256').update(content).digest('hex');

/** `vite build` itself: not Vitest, Storybook or `vite dev`, which load the same configuration. */
const isWebsiteProductionBuild = (): boolean =>
  /(^|[\\/])vite(\.js)?$/.test(process.argv[1] ?? '') && process.argv[2] === 'build';

const isMissingFile = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');

/** Names the missing file and the command that creates it, instead of a bare ENOENT. */
class MissingGeneratedFileError extends Error {
  constructor(filePath: string, command: string, cause: unknown) {
    super(`Missing ${filePath}. Run \`${command}\` to generate it.`, { cause });
    this.name = 'MissingGeneratedFileError';
  }
}

/**
 * Reads and parses a generated JSON file, re-reading only when its modification time or size
 * changes, so a dev request does not parse a manifest the regenerator has not touched.
 */
const createJsonFileReader = <Value>(filePath: string, command: string): (() => Value) => {
  let cached: { stamp: string; value: Value } | undefined;

  return () => {
    try {
      const { mtimeNs, size } = statSync(filePath, { bigint: true });
      const stamp = `${mtimeNs}:${size}`;
      if (cached?.stamp === stamp) return cached.value;

      const value = JSON.parse(readFileSync(filePath, 'utf8')) as Value;
      cached = { stamp, value };
      return value;
    } catch (error) {
      if (isMissingFile(error)) throw new MissingGeneratedFileError(filePath, command, error);
      throw error;
    }
  };
};

const assertPublicPlaygroundFile = (filePath: string, digest: string): string => {
  if (!playgroundFilePattern.test(filePath)) {
    throw new Error(`Invalid playground manifest file path: ${filePath}`);
  }
  if (!digestPattern.test(digest)) {
    throw new Error(`Invalid playground manifest digest for ${filePath}`);
  }
  return filePath;
};

/** Documents and stylesheets alike, as the production `_headers` rule sends them. */
const playgroundHeaders = (): Record<string, string> => playgroundResponseHeaders(false);

const getOpenGraphImageFilename = (manifest: OpenGraphManifest, routePath: string): string => {
  const hash = manifest.routes[routePath];
  if (!hash || !openGraphHashPattern.test(hash)) {
    throw new Error(`Invalid Open Graph manifest entry for ${routePath}.`);
  }
  return `${hash}.${manifest.extension}`;
};

/**
 * Maps `<page path>/open-graph.<extension>` to its cached image in dev, where
 * nothing has been emitted. A page with no image, or no manifest yet, falls through to SvelteKit.
 */
const matchOpenGraphImageRequest = (
  readManifest: () => OpenGraphManifest,
  pathname: string,
): string | null => {
  const match = /^(.*)\/open-graph\.[a-z]+$/.exec(pathname);
  if (!match) return null;

  let manifest: OpenGraphManifest;
  try {
    manifest = readManifest();
  } catch (error) {
    if (error instanceof MissingGeneratedFileError) return null;
    throw error;
  }

  if (!pathname.endsWith(`.${manifest.extension}`)) return null;
  const hash = manifest.routes[match[1] || '/'];
  return hash && openGraphHashPattern.test(hash) ? `${hash}.${manifest.extension}` : null;
};

/**
 * Resolves `virtual:content-enhancements-build-hash` to the bundle's current build hash, read each
 * time the module is loaded. The regenerator invalidates the module graph after a rebuild, so dev
 * serves the new `?v=` value. Dev may run before the bundle exists and falls back to `dev`; a
 * production build must not, or it would ship a permanent `?v=dev`.
 */
const contentEnhancementsBuildHash = (
  metadataPath: string,
  isProductionBuild: boolean,
): Plugin => ({
  name: 'content-enhancements-build-hash',
  resolveId(id) {
    return id === BUILD_HASH_MODULE_ID ? RESOLVED_BUILD_HASH_MODULE_ID : null;
  },
  load(id) {
    if (id !== RESOLVED_BUILD_HASH_MODULE_ID) return null;

    try {
      const { hash } = JSON.parse(readFileSync(metadataPath, 'utf8')) as { hash: string };
      return `export default ${JSON.stringify(hash)};`;
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      if (isProductionBuild) {
        throw new Error(
          `Missing ${metadataPath}. Run \`bun run content-enhancements:build\` before building the website.`,
          { cause: error },
        );
      }
      return `export default 'dev';`;
    }
  },
});

/**
 * Publishes everything generated ahead of time with the client bundle, rather than copying it in
 * afterwards, because prerendering follows every page's `og:image` and has to find the file.
 * Playground assets keep to the manifest's digests; each page's Open Graph image goes to
 * `<page path>/open-graph.<extension>`.
 */
const emitGeneratedAssets = (
  paths: ContentDevelopmentPaths,
  readPlaygroundManifest: () => PlaygroundManifest,
  readOpenGraphManifest: () => OpenGraphManifest,
): Plugin => ({
  name: 'emit-generated-assets',
  apply: (_config, environment) => environment.command === 'build' && !environment.isSsrBuild,
  async generateBundle() {
    const playgroundManifest = readPlaygroundManifest();
    const playgroundFiles = Object.entries(playgroundManifest.files).map(([filePath, digest]) =>
      assertPublicPlaygroundFile(filePath, digest),
    );

    await Promise.all(
      playgroundFiles.map(async (fileName) => {
        const source = await readFile(path.join(paths.generatedPlaygroundsDirectory, fileName));
        const expectedDigest = playgroundManifest.files[fileName];
        if (!expectedDigest || hashContent(source) !== expectedDigest) {
          throw new Error(`Playground asset digest mismatch for ${fileName}.`);
        }
        this.emitFile({
          type: 'asset',
          fileName: `${PLAYGROUND_URL_PREFIX.slice(1)}${fileName}`,
          source,
        });
      }),
    );

    const openGraphManifest = readOpenGraphManifest();
    await Promise.all(
      Object.keys(openGraphManifest.routes).map(async (routePath) => {
        const source = await readFile(
          path.join(
            paths.generatedOpenGraphDirectory,
            getOpenGraphImageFilename(openGraphManifest, routePath),
          ),
        );
        const directory = routePath === '/' ? '' : `${routePath.slice(1)}/`;
        this.emitFile({
          type: 'asset',
          fileName: `${directory}open-graph.${openGraphManifest.extension}`,
          source,
        });
      }),
    );
  },
});

/**
 * Registers the dev-only middlewares, in an order that matters: a page's Open Graph image lives
 * under the same `/courses/`, `/projects/` and `/writing/` prefixes as the content assets, so the
 * specific servers go first and the content assets, which match by prefix alone, go last.
 * Order: Open Graph images, enhancements, playgrounds, content assets.
 */
const serveGeneratedAssets = (
  options: { workspaceRoot: string },
  paths: ContentDevelopmentPaths,
  readOpenGraphManifest: () => OpenGraphManifest,
): Plugin => ({
  name: 'serve-generated-assets',
  configureServer(server) {
    server.middlewares.use(
      serveStaticDirectory({
        rootDirectory: paths.generatedOpenGraphDirectory,
        mimeTypes: OPEN_GRAPH_IMAGE_MIME_TYPES,
        matchRequest: (pathname) => matchOpenGraphImageRequest(readOpenGraphManifest, pathname),
      }),
    );
    server.middlewares.use(
      serveStaticDirectory({
        rootDirectory: paths.generatedEnhancementsDirectory,
        mimeTypes: GENERATED_ASSET_MIME_TYPES,
        matchRequest: (pathname) =>
          pathname.startsWith(paths.generatedEnhancementsUrlPrefix)
            ? pathname.slice(paths.generatedEnhancementsUrlPrefix.length)
            : null,
      }),
    );
    server.middlewares.use(
      serveStaticDirectory({
        rootDirectory: paths.generatedPlaygroundsDirectory,
        mimeTypes: PLAYGROUND_ASSET_MIME_TYPES,
        headers: playgroundHeaders,
        // Dev keeps hashes from earlier rebuilds, so any well-formed name is served, not only
        // the ones the current manifest lists.
        matchRequest: (pathname) => {
          if (!pathname.startsWith(PLAYGROUND_URL_PREFIX)) return null;
          const relativeFilePath = pathname.slice(PLAYGROUND_URL_PREFIX.length);
          return playgroundFilePattern.test(relativeFilePath) ? relativeFilePath : null;
        },
      }),
    );
    server.middlewares.use(
      serveStaticDirectory({
        rootDirectory: options.workspaceRoot,
        mimeTypes: IMAGE_ASSET_MIME_TYPES,
        matchRequest: (pathname) =>
          paths.contentAssetPathPrefixes.some((prefix) => pathname.startsWith(prefix))
            ? pathname.slice(1)
            : null,
      }),
    );
  },
});

/** Returns the ordered Vite plugins that keep generated content fresh in dev and reachable in builds. */
export function contentDevelopmentPlugins(
  options: ContentDevelopmentPluginsOptions,
): PluginOption[] {
  const paths = { ...contentDevelopmentPaths(options.workspaceRoot), ...options.paths };
  const readPlaygroundManifest = createJsonFileReader<PlaygroundManifest>(
    paths.playgroundManifestPath,
    'bun run playgrounds:build',
  );
  const readOpenGraphManifest = createJsonFileReader<OpenGraphManifest>(
    path.join(paths.generatedOpenGraphDirectory, 'manifest.json'),
    'bun run open-graph:build',
  );

  return [
    regenerateGeneratedContent({ ...paths, debounceMs: options.debounceMs }),
    emitGeneratedAssets(paths, readPlaygroundManifest, readOpenGraphManifest),
    serveGeneratedAssets(options, paths, readOpenGraphManifest),
    contentEnhancementsBuildHash(
      paths.contentEnhancementsMetadataPath,
      options.isProductionBuild ?? isWebsiteProductionBuild(),
    ),
  ];
}
