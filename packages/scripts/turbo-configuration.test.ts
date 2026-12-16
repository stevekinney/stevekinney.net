import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

const turboPath = path.resolve(import.meta.dirname, '../../turbo.json');

type TurboTask = {
  inputs?: string[];
  outputs?: string[];
  dependsOn?: string[];
  cache?: boolean;
  env?: string[];
};

const readTurboTasks = async (): Promise<Record<string, TurboTask>> => {
  const configuration = JSON.parse(await readFile(turboPath, 'utf8')) as {
    tasks: Record<string, TurboTask>;
  };
  return configuration.tasks;
};

describe('turbo content history revision', () => {
  test('is declared per task, never globally', async () => {
    const configuration = JSON.parse(await readFile(turboPath, 'utf8')) as {
      globalEnv?: string[];
      tasks: Record<string, TurboTask>;
    };
    // A global declaration would change every task hash on every commit.
    expect(configuration.globalEnv ?? []).not.toContain('CONTENT_GIT_REVISION');
    // Turbo runs in strict environment mode, so a task that reads the history must declare it.
    for (const taskName of [
      '@stevekinney/scripts#content:build',
      '@stevekinney/scripts#content:validate',
      '@stevekinney/scripts#content:check',
      '@stevekinney/scripts#content:fix',
      '@stevekinney/scripts#test:unit',
    ]) {
      expect(configuration.tasks[taskName]?.env).toContain('CONTENT_GIT_REVISION');
    }
  });
});

describe('turbo generated asset graph', () => {
  test('keeps website build cache outputs needed by preview and build reports', async () => {
    const tasks = await readTurboTasks();
    expect(tasks['@stevekinney/website#build']?.outputs).toEqual([
      'build/**',
      '.svelte-kit/output/**',
    ]);
  });

  test('tracks generated asset recipes and transitive utility inputs', async () => {
    const tasks = await readTurboTasks();
    expect(tasks['@stevekinney/scripts#content:build']?.inputs).toEqual(
      expect.arrayContaining([
        'build-artifacts.ts',
        '../utilities/**/*.ts',
        '!../utilities/**/*.test.ts',
        // `validation.ts` checks that an experiment route has a page, and `page-dates.ts` dates
        // each page by the last commit that touched its folder.
        '../../applications/website/src/routes/experiments/**',
        '../../applications/website/src/routes/privacy/**',
        '../../applications/website/src/routes/terms/**',
      ]),
    );
    expect(tasks['@stevekinney/scripts#playgrounds:build']?.inputs).toEqual(
      expect.arrayContaining([
        'build-artifacts.ts',
        'tailwind-playground.css',
        '../utilities/tailwind-playground-policy.ts',
      ]),
    );
    expect(tasks['@stevekinney/scripts#content-enhancements:build']?.inputs).toEqual(
      expect.arrayContaining([
        'content-enhancements-build.ts',
        'content-enhancement-build-hash.ts',
        'build-artifacts.ts',
        '../content-enhancements/src/**',
        '../utilities/**/*.ts',
        '!../utilities/**/*.test.ts',
      ]),
    );
    expect(tasks['@stevekinney/scripts#content:validate']?.inputs).toEqual(
      expect.arrayContaining([
        '../utilities/**/*.ts',
        '!../utilities/**/*.test.ts',
        '../../applications/website/src/routes/experiments/**/+page.svelte',
      ]),
    );
    // Neither task imports these, so editing them must not invalidate the collected content.
    for (const taskName of [
      '@stevekinney/scripts#content:build',
      '@stevekinney/scripts#content:validate',
    ]) {
      expect(tasks[taskName]?.inputs).not.toContain('run-with-content-history.ts');
    }
    // These write files the build report reads, so a cache hit has to restore them.
    expect(tasks['@stevekinney/scripts#playgrounds:build']?.outputs).toContain(
      '../../tmp/build-report/playground-build-metrics.json',
    );
    expect(tasks['@stevekinney/scripts#content-enhancements:build']?.outputs).toContain(
      '../../tmp/build-report/enhancement-build-metrics.json',
    );
    expect(tasks['@stevekinney/scripts#test:unit']?.inputs).toEqual(
      expect.arrayContaining([
        'build-report/**/*.ts',
        '../../turbo.json',
        'playgrounds-build.ts',
        'content-enhancements-build.ts',
        'sync-generated-browser-assets.ts',
        '../utilities/write-formatted-json.ts',
        '../utilities/**/*.ts',
      ]),
    );
    expect(tasks['@stevekinney/website#test:unit']?.inputs).toEqual(
      expect.arrayContaining([
        'plugins/**/*.ts',
        'tests/**/*.ts',
        'svelte.config.ts',
        '../../packages/utilities/**/*.ts',
        '../../packages/markdown/src/**/*.ts',
      ]),
    );
  });

  test('caches content validation on everything it reads and writes nothing', async () => {
    const tasks = await readTurboTasks();
    const task = tasks['@stevekinney/scripts#content:validate'];
    expect(task?.cache).not.toBe(false);
    expect(task?.outputs).toEqual([]);
    // Validation reads the manifest, the static attachments and the experiment pages besides
    // the documents, and the media extensions stay out because those files are git-ignored.
    expect(task?.inputs).toEqual(
      expect.arrayContaining([
        '../../image-manifest.json',
        '../../applications/website/static/**',
        '../../applications/website/src/routes/experiments/**/+page.svelte',
        '../../writing/**',
        '../../courses/**',
        '../../projects/**',
        '!../../courses/**/*.{png,jpg,jpeg,webp,avif,gif,svg,mp4,webm,ogv,mp3,wav,ogg,m4a,flac,pdf}',
      ]),
    );
  });

  test('never caches the image check, whose result depends on which image files are here', async () => {
    // Image files are not in git, so two checkouts of one commit can hold different files.
    const tasks = await readTurboTasks();
    expect(tasks['@stevekinney/scripts#images:check']?.cache).toBe(false);
  });

  test('keeps website watch checks behind generated browser asset producers', async () => {
    const tasks = await readTurboTasks();
    expect(tasks['@stevekinney/website#check:watch']?.dependsOn).toEqual(
      expect.arrayContaining([
        '@stevekinney/website#sync',
        '@stevekinney/scripts#content:build',
        '@stevekinney/scripts#playgrounds:build',
        '@stevekinney/scripts#content-enhancements:build',
      ]),
    );
  });

  test('renders Open Graph images before the build and tracks everything that affects them', async () => {
    const tasks = await readTurboTasks();
    const openGraphTask = tasks['@stevekinney/scripts#open-graph:build'];

    expect(openGraphTask?.dependsOn).toEqual(['@stevekinney/scripts#content:build']);
    expect(openGraphTask?.outputs).toEqual(['../../applications/website/.generated/open-graph/**']);
    expect(openGraphTask?.inputs).toEqual(
      expect.arrayContaining([
        '../../bun.lock',
        'open-graph-build.ts',
        'open-graph/**/*.ts',
        '../utilities/open-graph-hash.ts',
        '../../applications/website/static/fonts/**',
        '../utilities/metadata.ts',
        '../utilities/index-pages.ts',
        '../utilities/pagination.ts',
        '../../applications/website/src/routes/experiments/*/experiment.ts',
      ]),
    );
    // The build runs and imports only these scripts, so editing image tooling must not rebuild it.
    const buildInputs = tasks['@stevekinney/website#build']?.inputs ?? [];
    expect(buildInputs).not.toContain('../../packages/scripts/*.ts');
    expect(buildInputs).toEqual(
      expect.arrayContaining([
        '../../packages/scripts/content-paths.ts',
        '../../packages/scripts/run-with-sharp-runtime.ts',
        '../../packages/scripts/sync-generated-browser-assets.ts',
        '../../packages/scripts/response-headers-build.ts',
        '../../packages/scripts/finalize-website-build.ts',
        // The build writes a Markdown twin for each page prerendering left without one.
        '../../packages/scripts/agent-text-build.ts',
        '../../packages/scripts/html-to-markdown.ts',
      ]),
    );
    for (const taskName of ['@stevekinney/website#build', '@stevekinney/website#dev']) {
      expect(tasks[taskName]?.dependsOn).toContain('@stevekinney/scripts#open-graph:build');
    }
    // `vite.config.ts` computes the render digest from these to build `?v=` values.
    expect(tasks['@stevekinney/website#build']?.inputs).toEqual(
      expect.arrayContaining(['static/**', '../../packages/scripts/open-graph/**/*.ts']),
    );
  });

  test('does not duplicate generated producer outputs as downstream cache inputs', async () => {
    const tasks = await readTurboTasks();
    expect(tasks['@stevekinney/scripts#content:build']?.outputs ?? []).not.toContain(
      '../../applications/website/.generated/content-enhancements/**',
    );
    expect(tasks['@stevekinney/scripts#content-enhancements:build']?.outputs).toEqual([
      '../../applications/website/.generated/content-enhancements/**',
      '../../tmp/build-report/enhancement-build-metrics.json',
    ]);
    expect(tasks['@stevekinney/scripts#playgrounds:build']?.dependsOn).toContain(
      '@stevekinney/scripts#content:build',
    );
    expect(tasks['@stevekinney/scripts#playgrounds:build']?.inputs ?? []).not.toContain(
      '../../applications/website/.generated/playground-inputs.json',
    );
    expect(tasks['@stevekinney/website#build']?.dependsOn).toEqual(
      expect.arrayContaining([
        '@stevekinney/scripts#content:build',
        '@stevekinney/scripts#playgrounds:build',
        '@stevekinney/scripts#content-enhancements:build',
      ]),
    );
    expect(tasks['@stevekinney/website#build']?.inputs ?? []).not.toEqual(
      expect.arrayContaining([
        '.generated/content-data.json',
        '.generated/site-tailwind-candidates.txt',
        '.generated/playgrounds/**',
        '.generated/content-enhancements/**',
      ]),
    );
    expect(tasks['@stevekinney/website#test:unit']?.dependsOn).toEqual(
      expect.arrayContaining([
        '@stevekinney/scripts#content:build',
        '@stevekinney/scripts#playgrounds:build',
        '@stevekinney/scripts#content-enhancements:build',
      ]),
    );
    expect(tasks['@stevekinney/website#test:unit']?.inputs ?? []).not.toEqual(
      expect.arrayContaining(['.generated/playgrounds/**', '.generated/content-enhancements/**']),
    );
    expect(tasks['@stevekinney/website#check:watch']?.inputs ?? []).not.toEqual(
      expect.arrayContaining(['.generated/playgrounds/**', '.generated/content-enhancements/**']),
    );
  });
});
