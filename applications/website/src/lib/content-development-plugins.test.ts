import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLAYGROUND_CONTENT_SECURITY_POLICY } from '@stevekinney/utilities/tailwind-playground-policy';
import {
  contentDevelopmentPlugins,
  type ContentDevelopmentPaths,
} from '../../plugins/vite/content-development-plugins.ts';
import { regenerateGeneratedContent } from '../../plugins/vite/regenerate-generated-content.ts';
import { runMiddleware } from './middleware-harness.ts';

type Middleware = Parameters<typeof runMiddleware>[0];

type PluginWithServerHook = {
  name: string;
  configureServer: (server: { middlewares: { use: (middleware: Middleware) => void } }) => void;
};

type PluginWithGenerateBundle = {
  name: string;
  generateBundle: () => Promise<void>;
};

type PluginWithBuildHashModule = {
  name: string;
  resolveId: (id: string) => string | null;
  load: (id: string) => string | null;
};

const findNamed = <Plugin>(name: string, options: Parameters<typeof makePlugins>[0]): Plugin => {
  const plugin = makePlugins(options).find(
    (candidate) => (candidate as { name?: unknown }).name === name,
  );
  if (!plugin) throw new Error(`Expected to find Vite plugin '${name}'.`);
  return plugin as Plugin;
};

type PluginOptions = {
  isProductionBuild?: boolean;
  paths: Partial<ContentDevelopmentPaths>;
};

const makePlugins = (options: PluginOptions): unknown[] =>
  contentDevelopmentPlugins({
    workspaceRoot: temporaryDirectory,
    isProductionBuild: options.isProductionBuild,
    paths: {
      contentBuildScriptPath: '/content-build.ts',
      playgroundsBuildScriptPath: '/playgrounds-build.ts',
      openGraphBuildScriptPath: '/open-graph-build.ts',
      contentEnhancementsBuildScriptPath: '/content-enhancements-build.ts',
      workingDirectory: temporaryDirectory,
      contentAssetPathPrefixes: ['/courses/', '/writing/'],
      ...options.paths,
    },
  }) as unknown[];

/** Registers the dev middlewares and returns them in the order the plugin added them. */
const serveMiddlewares = (options: PluginOptions): Middleware[] => {
  const middlewares: Middleware[] = [];
  findNamed<PluginWithServerHook>('serve-generated-assets', options).configureServer({
    middlewares: { use: (middleware) => middlewares.push(middleware) },
  });
  return middlewares;
};

/** Runs the middlewares as Connect would: the first one to answer wins, the rest never see it. */
const requestThroughChain = async (middlewares: Middleware[], url: string, method = 'GET') => {
  for (const middleware of middlewares) {
    const result = await runMiddleware(middleware, { url, method });
    if (!result.passedThrough) return result;
    if (result.error) throw result.error;
  }
  return null;
};

const digest = (content: string): string => createHash('sha256').update(content).digest('hex');

let temporaryDirectory: string;
let generatedEnhancementsDirectory: string;
let generatedPlaygroundsDirectory: string;
let playgroundManifestPath: string;
let generatedOpenGraphDirectory: string;

describe('contentDevelopmentPlugins', () => {
  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'content-development-plugins-'));
    generatedEnhancementsDirectory = path.join(temporaryDirectory, 'content-enhancements');
    generatedPlaygroundsDirectory = path.join(temporaryDirectory, 'playgrounds');
    playgroundManifestPath = path.join(generatedPlaygroundsDirectory, 'manifest.json');
    generatedOpenGraphDirectory = path.join(temporaryDirectory, 'open-graph');
    await mkdir(generatedEnhancementsDirectory, { recursive: true });
    await mkdir(generatedPlaygroundsDirectory, { recursive: true });
    await mkdir(generatedOpenGraphDirectory, { recursive: true });
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  const pluginOptions = (extra: Partial<ContentDevelopmentPaths> = {}): PluginOptions => ({
    paths: {
      generatedEnhancementsDirectory,
      generatedPlaygroundsDirectory,
      playgroundManifestPath,
      generatedOpenGraphDirectory,
      contentEnhancementsMetadataPath: path.join(
        generatedEnhancementsDirectory,
        '.build-metadata.json',
      ),
      ...extra,
    },
  });

  const emitAssets = async (options: PluginOptions = pluginOptions()) => {
    const emitted: Array<{ fileName: string; source: Uint8Array | string }> = [];
    const plugin = findNamed<PluginWithGenerateBundle>('emit-generated-assets', options);
    await plugin.generateBundle.call({
      emitFile: (asset: { fileName: string; source: Uint8Array | string }) => emitted.push(asset),
    });
    return emitted;
  };

  const writeOpenGraphCache = async (): Promise<void> => {
    await writeFile(path.join(generatedOpenGraphDirectory, 'aaaaaaaaaaaaaaaa.jpg'), 'home');
    await writeFile(path.join(generatedOpenGraphDirectory, 'bbbbbbbbbbbbbbbb.jpg'), 'projects');
    await writeFile(
      path.join(generatedOpenGraphDirectory, 'manifest.json'),
      JSON.stringify({
        renderDigest: 'digest',
        extension: 'jpg',
        routes: { '/': 'aaaaaaaaaaaaaaaa', '/projects': 'bbbbbbbbbbbbbbbb' },
      }),
    );
  };

  const writePlaygroundManifest = (files: Record<string, string>): Promise<void> =>
    writeFile(
      playgroundManifestPath,
      JSON.stringify({ version: 1, examples: [], files, configurationCount: 1 }),
    );

  it('emits each Open Graph image at its page path', async () => {
    await writeOpenGraphCache();
    await writePlaygroundManifest({});

    const emitted = await emitAssets();

    expect(
      Object.fromEntries(emitted.map((asset) => [asset.fileName, asset.source.toString()])),
    ).toEqual({ 'open-graph.jpg': 'home', 'projects/open-graph.jpg': 'projects' });
  });

  it('fails the build when a manifest route has no cached Open Graph image', async () => {
    await writeOpenGraphCache();
    await writePlaygroundManifest({});
    await rm(path.join(generatedOpenGraphDirectory, 'bbbbbbbbbbbbbbbb.jpg'));

    await expect(emitAssets()).rejects.toThrow(/ENOENT/);
  });

  it('names the missing Open Graph manifest and the command that creates it', async () => {
    await writePlaygroundManifest({});

    await expect(emitAssets()).rejects.toThrow(
      new RegExp(`Missing ${generatedOpenGraphDirectory}/manifest.json.*open-graph:build`),
    );
  });

  it('names the missing playground manifest and the command that creates it', async () => {
    await writeOpenGraphCache();

    await expect(emitAssets()).rejects.toThrow(
      new RegExp(`Missing ${playgroundManifestPath}.*playgrounds:build`),
    );
  });

  it('serves Open Graph images by page path in development', async () => {
    await writeOpenGraphCache();
    const middlewares = serveMiddlewares(pluginOptions());

    const home = await requestThroughChain(middlewares, '/open-graph.jpg?v=1');
    expect(home?.body).toBe('home');
    expect(home?.headers.get('Content-Type')).toBe('image/jpeg');
    expect((await requestThroughChain(middlewares, '/projects/open-graph.jpg'))?.body).toBe(
      'projects',
    );
    // A page without an image, and the wrong extension, fall through to SvelteKit.
    expect(await requestThroughChain(middlewares, '/writing/open-graph.jpg')).toBeNull();
    expect(await requestThroughChain(middlewares, '/projects/open-graph.png')).toBeNull();
  });

  it('falls through when no Open Graph manifest has been generated yet', async () => {
    const middlewares = serveMiddlewares(pluginOptions());
    expect(await requestThroughChain(middlewares, '/open-graph.jpg')).toBeNull();
  });

  it('picks up a regenerated Open Graph manifest without a restart', async () => {
    await writeOpenGraphCache();
    const middlewares = serveMiddlewares(pluginOptions());
    expect(await requestThroughChain(middlewares, '/writing/open-graph.jpg')).toBeNull();

    await writeFile(path.join(generatedOpenGraphDirectory, 'cccccccccccccccc.jpg'), 'writing');
    await writeFile(
      path.join(generatedOpenGraphDirectory, 'manifest.json'),
      JSON.stringify({
        renderDigest: 'digest',
        extension: 'jpg',
        routes: { '/': 'aaaaaaaaaaaaaaaa', '/writing': 'cccccccccccccccc' },
      }),
    );

    expect((await requestThroughChain(middlewares, '/writing/open-graph.jpg'))?.body).toBe(
      'writing',
    );
  });

  it('registers the middlewares in a fixed order, with content assets last', async () => {
    await writeOpenGraphCache();
    // The same URL is a content asset on disk and a page's Open Graph image; the image must win.
    await mkdir(path.join(temporaryDirectory, 'writing'), { recursive: true });
    await writeFile(path.join(temporaryDirectory, 'writing', 'open-graph.jpg'), 'content asset');
    await writeFile(path.join(temporaryDirectory, 'writing', 'diagram.png'), 'diagram');
    await writeFile(path.join(generatedOpenGraphDirectory, 'cccccccccccccccc.jpg'), 'card');
    await writeFile(
      path.join(generatedOpenGraphDirectory, 'manifest.json'),
      JSON.stringify({
        renderDigest: 'digest',
        extension: 'jpg',
        routes: { '/writing': 'cccccccccccccccc' },
      }),
    );

    const middlewares = serveMiddlewares(pluginOptions());

    expect(middlewares).toHaveLength(4);
    expect((await requestThroughChain(middlewares, '/writing/open-graph.jpg'))?.body).toBe('card');
    expect((await requestThroughChain(middlewares, '/writing/diagram.png'))?.body).toBe('diagram');
    // Only the last middleware serves workspace files.
    expect((await runMiddleware(middlewares[3]!, { url: '/writing/diagram.png' })).body).toBe(
      'diagram',
    );
    expect(
      (await runMiddleware(middlewares[0]!, { url: '/writing/diagram.png' })).passedThrough,
    ).toBe(true);
  });

  it('serves content assets from the workspace by prefix, and nothing outside the prefixes', async () => {
    await mkdir(path.join(temporaryDirectory, 'courses'), { recursive: true });
    await writeFile(path.join(temporaryDirectory, 'courses', 'figure.svg'), '<svg/>');
    await writeFile(path.join(temporaryDirectory, 'secret.png'), 'secret');
    const middlewares = serveMiddlewares(pluginOptions());

    const figure = await requestThroughChain(middlewares, '/courses/figure.svg');
    expect(figure?.body).toBe('<svg/>');
    expect(figure?.headers.get('Content-Type')).toBe('image/svg+xml');
    expect(await requestThroughChain(middlewares, '/secret.png')).toBeNull();
  });

  it('refreshes committed history on later rebuilds without changing the parent revision', async () => {
    const git = (argumentsList: string[], date?: string): string =>
      execFileSync('git', argumentsList, {
        cwd: temporaryDirectory,
        encoding: 'utf8',
        env: {
          ...process.env,
          ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}),
        },
      }).trim();
    git(['init', '-q']);
    git(['config', 'user.email', 'tests@example.com']);
    git(['config', 'user.name', 'Tests']);
    const contentDirectory = path.join(temporaryDirectory, 'writing');
    const contentFile = path.join(contentDirectory, 'post.md');
    await mkdir(contentDirectory);
    const frontmatter = '---\ntitle: Post\ndescription: A post.\ndate: 2024-01-01\n---\n';
    await writeFile(contentFile, `${frontmatter}\nOriginal body.\n`);
    git(['add', 'writing']);
    git(['commit', '-qm', 'initial'], '2024-01-01T00:00:00Z');
    const initialRevision = git(['rev-parse', 'HEAD']);
    vi.stubEnv('CONTENT_GIT_REVISION', initialRevision);

    const historyModule = fileURLToPath(
      new URL('../../../../packages/scripts/content-repository/git-history.ts', import.meta.url),
    );
    const resultFile = path.join(temporaryDirectory, 'history.json');
    const buildScript = path.join(temporaryDirectory, 'build-history.ts');
    const playgroundsBuildScript = path.join(temporaryDirectory, 'build-playgrounds.ts');
    await writeFile(
      buildScript,
      [
        `import { collectContentHistory } from ${JSON.stringify(historyModule)};`,
        'const history = await collectContentHistory(process.cwd());',
        `await Bun.write(${JSON.stringify(resultFile)}, JSON.stringify({revision: history.revision, modified: history.modified.get('writing/post.md')}));`,
        'process.exit(0);',
      ].join('\n'),
    );
    await writeFile(playgroundsBuildScript, 'process.exit(0);\n');

    const plugin = regenerateGeneratedContent({
      contentBuildScriptPath: buildScript,
      playgroundsBuildScriptPath: playgroundsBuildScript,
      openGraphBuildScriptPath: playgroundsBuildScript,
      contentEnhancementsBuildScriptPath: playgroundsBuildScript,
      workingDirectory: temporaryDirectory,
      contentDirectories: [contentDirectory],
      contentDependencyPaths: [],
      enhancementSourceDirectories: [],
      enhancementDependencyPaths: [],
      playgroundDependencyPaths: [],
      openGraphDependencyPaths: [],
      sharedBuildDependencyPaths: [],
      debounceMs: 0,
    });
    if (
      !plugin ||
      typeof plugin !== 'object' ||
      !('configureServer' in plugin) ||
      typeof plugin.configureServer !== 'function'
    ) {
      throw new Error('Expected a content regeneration server hook.');
    }
    const watcher = Object.assign(new EventEmitter(), { add: () => {} });
    const events = new EventEmitter();
    Reflect.apply(plugin.configureServer, undefined, [
      {
        watcher,
        moduleGraph: { invalidateAll: () => {} },
        ws: { send: () => events.emit('reload') },
        config: {
          logger: { error: (message: string) => events.emit('error', new Error(message)) },
        },
      },
    ]);
    const rebuild = async (): Promise<{ revision: string; modified: string }> => {
      const completed = once(events, 'reload');
      watcher.emit('change', contentFile);
      await completed;
      return JSON.parse(await readFile(resultFile, 'utf8'));
    };
    expect(await rebuild()).toEqual({
      revision: initialRevision,
      modified: '2024-01-01T00:00:00.000Z',
    });

    await writeFile(contentFile, `${frontmatter}\nUpdated body.\n`);
    git(['add', 'writing']);
    git(['commit', '-qm', 'update body'], '2024-01-02T00:00:00Z');
    expect(await rebuild()).toEqual({
      revision: git(['rev-parse', 'HEAD']),
      modified: '2024-01-02T00:00:00.000Z',
    });
    expect(process.env.CONTENT_GIT_REVISION).toBe(initialRevision);
  });

  it('serves generated CSS enhancement assets during development', async () => {
    await writeFile(path.join(generatedEnhancementsDirectory, 'enhancements.css'), 'body {}\n');

    const result = await requestThroughChain(
      serveMiddlewares(pluginOptions()),
      '/generated/content-enhancements/enhancements.css',
    );

    expect(result?.headers.get('Content-Type')).toBe('text/css; charset=utf-8');
    expect(result?.body).toBe('body {}\n');
  });

  it('serves manifest-listed playground documents with the shared policy', async () => {
    const htmlFile = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html';
    const html = '<!doctype html>\n';
    await writeFile(path.join(generatedPlaygroundsDirectory, htmlFile), html);
    await writePlaygroundManifest({ [htmlFile]: digest(html) });

    const result = await requestThroughChain(
      serveMiddlewares(pluginOptions()),
      `/generated/playgrounds/${htmlFile}`,
    );

    expect(result?.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(result?.headers.get('Content-Security-Policy')).toBe(PLAYGROUND_CONTENT_SECURITY_POLICY);
    expect(result?.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(result?.headers.get('Cache-Control')).toBe('no-cache');
    expect(result?.body).toBe(html);
  });

  it('serves retained dev playground hashes without requiring current manifest membership', async () => {
    const htmlFile = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.html';
    await writeFile(path.join(generatedPlaygroundsDirectory, htmlFile), '<!doctype html>\n');
    await writePlaygroundManifest({});

    const result = await requestThroughChain(
      serveMiddlewares(pluginOptions()),
      `/generated/playgrounds/${htmlFile}`,
    );

    expect(result?.body).toBe('<!doctype html>\n');
  });

  it('serves playground documents before any manifest exists', async () => {
    const htmlFile = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.html';
    await writeFile(path.join(generatedPlaygroundsDirectory, htmlFile), '<!doctype html>\n');

    const result = await requestThroughChain(
      serveMiddlewares(pluginOptions()),
      `/generated/playgrounds/${htmlFile}`,
    );

    expect(result?.body).toBe('<!doctype html>\n');
  });

  it('serves playground CSS without the document sandbox policy', async () => {
    const cssFile = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.css';
    const css = 'body {}\n';
    await writeFile(path.join(generatedPlaygroundsDirectory, cssFile), css);
    await writePlaygroundManifest({ [cssFile]: digest(css) });

    const result = await requestThroughChain(
      serveMiddlewares(pluginOptions()),
      `/generated/playgrounds/${cssFile}`,
    );

    expect(result?.headers.get('Content-Type')).toBe('text/css; charset=utf-8');
    expect(result?.headers.get('Content-Security-Policy')).toBe(PLAYGROUND_CONTENT_SECURITY_POLICY);
    expect(result?.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(result?.headers.get('Cache-Control')).toBe('no-cache');
  });

  it('emits only manifest-listed playground files whose bytes match their digests', async () => {
    const htmlFile = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html';
    const cssFile = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.css';
    const html = '<!doctype html>\n';
    const css = 'body {}\n';
    await writeFile(path.join(generatedPlaygroundsDirectory, htmlFile), html);
    await writeFile(path.join(generatedPlaygroundsDirectory, cssFile), css);
    await writePlaygroundManifest({ [htmlFile]: digest(html), [cssFile]: digest(css) });
    await writeOpenGraphCache();

    const emitted = await emitAssets();

    expect(
      emitted
        .map((asset) => asset.fileName)
        .filter((fileName) => fileName.startsWith('generated/'))
        .sort(),
    ).toEqual([`generated/playgrounds/${htmlFile}`, `generated/playgrounds/${cssFile}`].sort());
  });

  it('rejects emitted playground files when the manifest digest is stale', async () => {
    const htmlFile = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html';
    await writeFile(path.join(generatedPlaygroundsDirectory, htmlFile), '<!doctype html>\n');
    await writePlaygroundManifest({
      [htmlFile]: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    });
    await writeOpenGraphCache();

    await expect(emitAssets()).rejects.toThrow(/digest mismatch/);
  });

  describe('the enhancement bundle build hash', () => {
    const loadBuildHash = (options: PluginOptions): string | null => {
      const plugin = findNamed<PluginWithBuildHashModule>(
        'content-enhancements-build-hash',
        options,
      );
      const resolved = plugin.resolveId('virtual:content-enhancements-build-hash');
      if (!resolved) throw new Error('Expected the virtual module to resolve.');
      return plugin.load(resolved);
    };

    it('resolves only its own module', () => {
      const plugin = findNamed<PluginWithBuildHashModule>(
        'content-enhancements-build-hash',
        pluginOptions(),
      );
      expect(plugin.resolveId('./something-else')).toBeNull();
      expect(plugin.load('./something-else')).toBeNull();
    });

    it('serves the hash currently on disk, so a rebuild changes it without a restart', async () => {
      const hashPath = path.join(generatedEnhancementsDirectory, '.build-metadata.json');
      await writeFile(hashPath, JSON.stringify({ hash: 'first', files: {} }));
      expect(loadBuildHash(pluginOptions())).toBe('export default "first";');

      await writeFile(hashPath, JSON.stringify({ hash: 'second', files: {} }));
      expect(loadBuildHash(pluginOptions())).toBe('export default "second";');
    });

    it('falls back to dev outside a production build when the bundle has not been built', () => {
      expect(loadBuildHash(pluginOptions())).toBe("export default 'dev';");
    });

    it('fails a production build that has no hash, naming the file and the command', () => {
      expect(() => loadBuildHash({ ...pluginOptions(), isProductionBuild: true })).toThrow(
        /Missing .*\.build-metadata\.json\. Run `bun run content-enhancements:build`/,
      );
    });

    it('serves the hash to a production build that has one', async () => {
      await writeFile(
        path.join(generatedEnhancementsDirectory, '.build-metadata.json'),
        JSON.stringify({ hash: 'abc123', files: {} }),
      );
      expect(loadBuildHash({ ...pluginOptions(), isProductionBuild: true })).toBe(
        'export default "abc123";',
      );
    });
  });
});
