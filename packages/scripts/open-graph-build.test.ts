import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { GeneratedContent } from '@stevekinney/utilities/content-types';
import {
  buildOpenGraphHash,
  getOpenGraphImagePath,
  type OpenGraphPageInput,
} from '@stevekinney/utilities/open-graph-hash';

import { generatedContentDataPath, websiteRoot } from './content-paths.ts';
import { generateOpenGraphImages, type OpenGraphManifest } from './open-graph/generate.ts';
import { computeOpenGraphRenderDigest } from './open-graph/render-digest.ts';
import { collectOpenGraphRoutes, type OpenGraphRoute } from './open-graph/routes.ts';

let temporaryDirectory: string;

beforeEach(async () => {
  temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'open-graph-build-'));
});

afterEach(async () => {
  await rm(temporaryDirectory, { recursive: true, force: true });
});

describe('buildOpenGraphHash', () => {
  const input = { title: 'Hello World', description: 'Testing the hash' };

  test('is stable for the same digest and inputs', () => {
    expect(buildOpenGraphHash('digest', input)).toBe(buildOpenGraphHash('digest', { ...input }));
    expect(buildOpenGraphHash('digest', input)).toMatch(/^[a-f0-9]{16}$/);
  });

  test('treats a missing description like an empty one', () => {
    expect(buildOpenGraphHash('digest', { title: 'Hello', description: null })).toBe(
      buildOpenGraphHash('digest', { title: 'Hello', description: '' }),
    );
  });

  test('changes when the title, the description, or the render digest changes', () => {
    const hashes = new Set([
      buildOpenGraphHash('digest', input),
      buildOpenGraphHash('digest', { ...input, title: 'Hello World!' }),
      buildOpenGraphHash('digest', { ...input, description: 'Updated description' }),
      buildOpenGraphHash('another-digest', input),
    ]);

    expect(hashes.size).toBe(4);
  });

  test('does not confuse where the title ends and the description begins', () => {
    expect(buildOpenGraphHash('digest', { title: 'a', description: 'bc' })).not.toBe(
      buildOpenGraphHash('digest', { title: 'ab', description: 'c' }),
    );
  });

  test('publishes the home image at the root and every other image under its page', () => {
    expect(getOpenGraphImagePath('/')).toBe('/open-graph.jpg');
    expect(getOpenGraphImagePath('/writing/setup-python')).toBe(
      '/writing/setup-python/open-graph.jpg',
    );
  });
});

describe('computeOpenGraphRenderDigest', () => {
  const writeFixture = async (name: string, contents: string): Promise<string> => {
    const filePath = path.join(temporaryDirectory, name);
    await writeFile(filePath, contents);
    return filePath;
  };

  const createOptions = async () => ({
    sourcePaths: [await writeFixture('template.ts', 'export const template = 1;\n')],
    fontPaths: [await writeFixture('font.woff', 'font bytes')],
    settings: { width: 1200, height: 630, format: 'jpeg', quality: 90 },
    rendererVersions: { satori: '1.0.0', sharp: '1.0.0' },
  });

  test('is stable while nothing that affects pixels changes', async () => {
    const options = await createOptions();

    expect(computeOpenGraphRenderDigest(options)).toBe(computeOpenGraphRenderDigest(options));
    expect(computeOpenGraphRenderDigest()).toBe(computeOpenGraphRenderDigest());
  });

  test('changes when the template source changes', async () => {
    const options = await createOptions();
    const before = computeOpenGraphRenderDigest(options);

    await writeFile(options.sourcePaths[0], 'export const template = 2;\n');

    expect(computeOpenGraphRenderDigest(options)).not.toBe(before);
  });

  test('changes when a font file changes', async () => {
    const options = await createOptions();
    const before = computeOpenGraphRenderDigest(options);

    await writeFile(options.fontPaths[0], 'different font bytes');

    expect(computeOpenGraphRenderDigest(options)).not.toBe(before);
  });

  test('changes when the size, format, or quality changes', async () => {
    const options = await createOptions();
    const digests = new Set([
      computeOpenGraphRenderDigest(options),
      computeOpenGraphRenderDigest({ ...options, settings: { ...options.settings, width: 600 } }),
      computeOpenGraphRenderDigest({
        ...options,
        settings: { ...options.settings, format: 'png' },
      }),
      computeOpenGraphRenderDigest({ ...options, settings: { ...options.settings, quality: 80 } }),
    ]);

    expect(digests.size).toBe(4);
  });

  test('changes when a rendering library is upgraded', async () => {
    const options = await createOptions();

    expect(
      computeOpenGraphRenderDigest({
        ...options,
        rendererVersions: { ...options.rendererVersions, satori: '1.0.1' },
      }),
    ).not.toBe(computeOpenGraphRenderDigest(options));
  });

  test('does not let bytes move between a source file and a font unnoticed', async () => {
    const first = {
      ...(await createOptions()),
      sourcePaths: [await writeFixture('first-source', 'ab')],
      fontPaths: [await writeFixture('first-font', 'c')],
    };
    const second = {
      ...first,
      sourcePaths: [await writeFixture('second-source', 'a')],
      fontPaths: [await writeFixture('second-font', 'bc')],
    };

    expect(computeOpenGraphRenderDigest(first)).not.toBe(computeOpenGraphRenderDigest(second));
  });
});

describe('generateOpenGraphImages', () => {
  const routes: OpenGraphRoute[] = [
    { path: '/', title: 'Home', description: 'The home page.' },
    { path: '/writing', title: 'Writing', description: 'Every post.' },
    { path: '/writing/first', title: 'First', description: 'A post.' },
  ];

  const createRecordingRenderer = () => {
    const rendered: OpenGraphPageInput[] = [];
    const render = async (input: OpenGraphPageInput): Promise<Uint8Array> => {
      rendered.push(input);
      return new TextEncoder().encode(`image:${input.title}`);
    };
    return { rendered, render };
  };

  const generate = (
    render: (input: OpenGraphPageInput) => Promise<Uint8Array>,
    overrides: { routes?: OpenGraphRoute[]; renderDigest?: string; concurrency?: number } = {},
  ) =>
    generateOpenGraphImages({
      routes: overrides.routes ?? routes,
      renderDigest: overrides.renderDigest ?? 'digest',
      outputDirectory: temporaryDirectory,
      extension: 'jpg',
      render,
      concurrency: overrides.concurrency,
    });

  const readManifest = async (): Promise<OpenGraphManifest> =>
    JSON.parse(
      await readFile(path.join(temporaryDirectory, 'manifest.json'), 'utf8'),
    ) as OpenGraphManifest;

  test('orders the manifest by code unit, whatever the locale', async () => {
    const { render } = createRecordingRenderer();
    await generate(render, {
      routes: [
        { path: '/a', title: 'a', description: '' },
        { path: '/B', title: 'B', description: '' },
        { path: '/_', title: '_', description: '' },
      ],
    });

    expect(Object.keys((await readManifest()).routes)).toEqual(['/B', '/_', '/a']);
  });

  test('names the page whose image could not be rendered', async () => {
    const render = async (input: OpenGraphPageInput): Promise<Uint8Array> => {
      if (input.title === 'First') throw new Error('font missing');
      return new TextEncoder().encode(input.title);
    };

    await expect(generate(render)).rejects.toThrow(
      'Could not render the Open Graph image for /writing/first: font missing',
    );
  });

  test('renders every image into a file named by its hash and records each route', async () => {
    const { rendered, render } = createRecordingRenderer();

    expect(await generate(render)).toEqual({ routes: 3, images: 3, rendered: 3, pruned: 0 });
    expect(rendered).toHaveLength(3);

    const manifest = await readManifest();
    expect(manifest.renderDigest).toBe('digest');
    expect(manifest.extension).toBe('jpg');
    expect(Object.keys(manifest.routes)).toEqual(['/', '/writing', '/writing/first']);

    for (const route of routes) {
      const hash = buildOpenGraphHash('digest', route);
      expect(manifest.routes[route.path]).toBe(hash);
      expect(await readFile(path.join(temporaryDirectory, `${hash}.jpg`), 'utf8')).toBe(
        `image:${route.title}`,
      );
    }
  });

  test('renders nothing when every image is already cached', async () => {
    await generate(createRecordingRenderer().render);
    const manifestBefore = await readFile(path.join(temporaryDirectory, 'manifest.json'), 'utf8');
    const second = createRecordingRenderer();

    expect(await generate(second.render)).toEqual({ routes: 3, images: 3, rendered: 0, pruned: 0 });
    expect(second.rendered).toEqual([]);
    expect(await readFile(path.join(temporaryDirectory, 'manifest.json'), 'utf8')).toBe(
      manifestBefore,
    );
  });

  test('renders only the image whose inputs changed and prunes the one it replaced', async () => {
    await generate(createRecordingRenderer().render);
    const second = createRecordingRenderer();
    const changed = routes.map((route) =>
      route.path === '/writing/first' ? { ...route, title: 'First, Revised' } : route,
    );

    expect(await generate(second.render, { routes: changed })).toEqual({
      routes: 3,
      images: 3,
      rendered: 1,
      pruned: 1,
    });
    expect(second.rendered.map((input) => input.title)).toEqual(['First, Revised']);
    expect(
      (await readdir(temporaryDirectory)).includes(
        `${buildOpenGraphHash('digest', routes[2])}.jpg`,
      ),
    ).toBe(false);
  });

  test('renders everything again when the render digest changes', async () => {
    await generate(createRecordingRenderer().render);
    const second = createRecordingRenderer();

    expect(await generate(second.render, { renderDigest: 'new-template' })).toEqual({
      routes: 3,
      images: 3,
      rendered: 3,
      pruned: 3,
    });
    expect((await readdir(temporaryDirectory)).sort()).toEqual(
      [
        'manifest.json',
        ...routes.map((route) => `${buildOpenGraphHash('new-template', route)}.jpg`),
      ].sort(),
    );
  });

  test('prunes images whose route was removed', async () => {
    await generate(createRecordingRenderer().render);
    const second = createRecordingRenderer();

    expect(await generate(second.render, { routes: routes.slice(0, 2) })).toEqual({
      routes: 2,
      images: 2,
      rendered: 0,
      pruned: 1,
    });
    expect((await readManifest()).routes['/writing/first']).toBeUndefined();
  });

  test('renders one image for routes that share a title and description', async () => {
    const { rendered, render } = createRecordingRenderer();
    const shared = [...routes, { ...routes[1], path: '/writing/duplicate' }];

    expect(await generate(render, { routes: shared })).toEqual({
      routes: 4,
      images: 3,
      rendered: 3,
      pruned: 0,
    });
    expect(rendered).toHaveLength(3);
    const manifest = await readManifest();
    expect(manifest.routes['/writing/duplicate']).toBe(manifest.routes['/writing']);
  });

  test('never renders more images at once than the concurrency limit', async () => {
    const manyRoutes = Array.from({ length: 12 }, (_, index) => ({
      path: `/writing/${index}`,
      title: `Post ${index}`,
      description: '',
    }));
    let inFlight = 0;
    let peak = 0;
    const render = async (): Promise<Uint8Array> => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return new Uint8Array([1]);
    };

    await generate(render, { routes: manyRoutes, concurrency: 3 });

    expect(peak).toBe(3);
  });
});

describe('collectOpenGraphRoutes', () => {
  const collect = async (): Promise<Map<string, OpenGraphRoute>> => {
    const content = JSON.parse(
      await readFile(generatedContentDataPath, 'utf8'),
    ) as GeneratedContent;
    const routes = await collectOpenGraphRoutes(content, websiteRoot);
    return new Map(routes.map((route) => [route.path, route]));
  };

  test('covers the home page, every index page, and paginated writing pages', async () => {
    const routes = await collect();

    expect(routes.get('/')?.title).toBe('Steve Kinney');
    expect(routes.get('/writing')?.title).toBe('Writing');
    expect(routes.get('/writing/page/2')).toMatchObject({
      title: 'Writing — Page 2',
      description: routes.get('/writing')?.description,
    });
    expect(routes.has('/writing/page/1')).toBe(false);
    expect(routes.get('/courses')?.title).toBe('Courses');
    expect(routes.get('/projects')?.title).toBe('Projects');
    expect(routes.get('/experiments')?.title).toBe('Experiments');
  });

  test('reads each experiment from the experiment.ts beside its page', async () => {
    const routes = await collect();

    expect(routes.get('/experiments/model-calculator')).toMatchObject({
      title: 'Model Pricing Calculator',
      description: expect.stringContaining('token usage'),
    });
  });

  test('uses the title and description each content page passes to its SEO tags', async () => {
    const routes = await collect();

    expect(routes.get('/writing/setup-python')).toMatchObject({
      title: 'Setting Up a Python Environment on macOS',
      description: expect.stringContaining('A brief guide'),
    });
    expect(routes.get('/courses/testing')).toMatchObject({
      title: 'Introduction to Testing',
      description: expect.stringContaining('testing'),
    });
    expect(routes.get('/courses/testing/the-basics')).toEqual({
      path: '/courses/testing/the-basics',
      title: 'Starting with Simple Tests | Introduction to Testing',
      description: 'Learn how to test basic expressions and functions using Vitest.',
    });
    expect(routes.get('/projects/weft')).toMatchObject({
      title: 'Weft',
      description: expect.stringContaining('Durable execution primitives'),
    });
  });

  test('has no route with a trailing slash, a nested extra segment, or a missing page', async () => {
    const routes = await collect();

    expect(routes.has('/courses/testing/')).toBe(false);
    expect(routes.has('/courses/testing/the-basics/extra')).toBe(false);
    expect(routes.has('/writing/does-not-exist')).toBe(false);
  });

  test('refuses two pages that claim the same path', async () => {
    const content = JSON.parse(
      await readFile(generatedContentDataPath, 'utf8'),
    ) as GeneratedContent;
    const [anyRoute] = Object.values(content.routes);

    await expect(
      collectOpenGraphRoutes(
        { ...content, routes: { [anyRoute.path]: { ...anyRoute, path: '/writing' } } },
        websiteRoot,
      ),
    ).rejects.toThrow(/Two pages claim/);
  });
});
