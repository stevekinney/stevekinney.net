import { EventEmitter } from 'node:events';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  __testing,
  regenerateGeneratedContent,
} from '../../plugins/vite/regenerate-generated-content';
import { contentDevelopmentPaths } from '../../plugins/vite/content-development-plugins.ts';

type BuildTask = 'content' | 'enhancements' | 'playgrounds' | 'open-graph';

type CommandRecord = { command: string; arguments: readonly string[] };

type FakeChildProcess = EventEmitter & { kill: () => void };

type ServerEventName = 'add' | 'change' | 'unlink' | 'unlinkDir';

type FakeServer = {
  config: { logger: { error: (message: string) => void } };
  watcher: EventEmitter & { add: (paths: string | string[]) => void };
  httpServer: EventEmitter;
  moduleGraph: { invalidateAll: () => void };
  ws: { send: (message: { type: string }) => void };
};

type RegenerateGeneratedContentPlugin = {
  configureServer: (server: FakeServer) => void;
  hotUpdate: {
    handler: (context: { file: string }) => [] | undefined;
    order: 'pre';
  };
};

const makeChild = (onKill: () => void): FakeChildProcess => {
  const child = new EventEmitter() as FakeChildProcess;
  child.kill = onKill;
  return child;
};

const waitForTimer = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

const waitForDebounce = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 60);
  });

const makeServer = (events: string[] = []): FakeServer => {
  const watcher = new EventEmitter() as FakeServer['watcher'];
  watcher.add = () => {};

  return {
    config: { logger: { error: () => {} } },
    watcher,
    httpServer: new EventEmitter(),
    moduleGraph: { invalidateAll: () => events.push('invalidate') },
    ws: { send: () => events.push('reload') },
  };
};

const configurePlugin = (
  options: {
    contentDirectory: string;
    contentDependencyPath: string;
    enhancementDirectory: string;
    enhancementDependencyPath: string;
    playgroundDependencyPath: string;
    sharedBuildDependencyPath: string;
    openGraphDependencyPath?: string;
    existenceDependency?: string;
    additionalDependency?: string;
    debounceMs?: number;
    spawnProcess?: (command: string, args: readonly string[]) => FakeChildProcess;
  },
  server: FakeServer,
): RegenerateGeneratedContentPlugin => {
  const plugin = regenerateGeneratedContent({
    contentBuildScriptPath: '/content-build.ts',
    playgroundsBuildScriptPath: '/playgrounds-build.ts',
    openGraphBuildScriptPath: '/open-graph-build.ts',
    contentEnhancementsBuildScriptPath: '/content-enhancements-build.ts',
    workingDirectory: '/',
    contentDirectories: [options.contentDirectory],
    contentDependencyPaths: [options.contentDependencyPath],
    enhancementSourceDirectories: [options.enhancementDirectory],
    enhancementDependencyPaths: [options.enhancementDependencyPath],
    playgroundDependencyPaths: [options.playgroundDependencyPath],
    sharedBuildDependencyPaths: [options.sharedBuildDependencyPath],
    openGraphDependencyPaths: [
      options.openGraphDependencyPath ?? '/workspace/packages/scripts/open-graph',
    ],
    existenceDependencies: options.existenceDependency ? [options.existenceDependency] : [],
    additionalDependencies: options.additionalDependency ? [options.additionalDependency] : [],
    debounceMs: options.debounceMs ?? 1,
    ...(options.spawnProcess
      ? {
          spawnProcess:
            options.spawnProcess as unknown as typeof import('node:child_process').spawn,
        }
      : {}),
  }) as unknown as RegenerateGeneratedContentPlugin;

  plugin.configureServer(server);
  return plugin;
};

describe('regenerateGeneratedContent', () => {
  it('suppresses Vite hot updates for changes owned by generated content rebuilds', () => {
    const server = makeServer();
    const plugin = configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
      },
      server,
    );

    expect(plugin.hotUpdate.order).toBe('pre');
    expect(plugin.hotUpdate.handler({ file: '/workspace/courses/tailwind/example.md' })).toEqual(
      [],
    );
    expect(
      plugin.hotUpdate.handler({
        file: '/workspace/packages/scripts/content-repository/markdown.ts',
      }),
    ).toEqual([]);
    expect(
      plugin.hotUpdate.handler({
        file: '/workspace/packages/content-enhancements/src/enhance-tables.ts',
      }),
    ).toEqual([]);
    expect(plugin.hotUpdate.handler({ file: '/workspace/app/src/routes/+page.svelte' })).toBe(
      undefined,
    );
  });

  it('waits for pending and debounced rebuilds before reloading the browser', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForTimer();
    expect(events).toEqual(['/content-build.ts']);

    server.watcher.emit(
      'change' satisfies ServerEventName,
      '/workspace/packages/content-enhancements/src/enhance-tables.ts',
    );
    children[0]?.emit('exit', 0);
    await waitForTimer();

    expect(events).toEqual(['/content-build.ts', '/playgrounds-build.ts']);

    children[1]?.emit('exit', 0);
    expect(events).toEqual(['/content-build.ts', '/playgrounds-build.ts', '/open-graph-build.ts']);

    children[2]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      '/content-enhancements-build.ts',
    ]);

    children[3]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      '/content-enhancements-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  it('drains still-debounced rebuilds before reloading the browser', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        debounceMs: 50,
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForDebounce();
    expect(events).toEqual(['/content-build.ts']);

    server.watcher.emit(
      'change' satisfies ServerEventName,
      '/workspace/packages/content-enhancements/src/enhance-tables.ts',
    );

    children[0]?.emit('exit', 0);
    children[1]?.emit('exit', 0);
    children[2]?.emit('exit', 0);

    expect(events).toEqual([
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      '/content-enhancements-build.ts',
    ]);

    children[3]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      '/content-enhancements-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  describe('task classification', () => {
    const root = '/workspace';
    const context = {
      contentRoots: [path.join(root, 'courses')],
      contentDependencies: [
        path.join(root, 'packages/scripts/content-repository'),
        path.join(root, 'packages/utilities/tailwind-playground-metadata.ts'),
      ],
      enhancementRoots: [path.join(root, 'packages/content-enhancements/src')],
      enhancementDependencies: [path.join(root, 'packages/scripts/content-enhancements-build.ts')],
      playgroundDependencies: [
        path.join(root, 'packages/scripts/playgrounds-build.ts'),
        path.join(root, 'packages/scripts/playground-document.ts'),
        path.join(root, 'packages/scripts/tailwind-playground.css'),
      ],
      openGraphDependencies: [
        path.join(root, 'packages/scripts/open-graph'),
        path.join(root, 'packages/scripts/open-graph-build.ts'),
      ],
      sharedBuildDependencies: [
        path.join(root, 'packages/scripts/build-artifacts.ts'),
        path.join(root, 'packages/scripts/content-paths.ts'),
        path.join(root, 'bun.lock'),
      ],
      additionalDependencies: [
        path.join(root, 'packages/markdown/src'),
        path.join(root, 'image-manifest.json'),
      ],
      existenceDependencies: [path.join(root, 'applications/website/static')],
    };

    const tasks = (
      filePath: string,
      event: 'add' | 'change' | 'unlink' | 'unlinkDir' = 'change',
    ): BuildTask[] => __testing.tasksForChangedPath(filePath, context, event) as BuildTask[];

    it('sends a markdown edit through content, playgrounds and Open Graph, in that order', () => {
      expect(tasks(path.join(root, 'courses/tailwind/example.md'))).toEqual([
        'content',
        'playgrounds',
        'open-graph',
      ]);
    });

    it('sends a media edit through content only', () => {
      expect(tasks(path.join(root, 'courses/tailwind/figure.png'))).toEqual(['content']);
      expect(tasks(path.join(root, 'courses/tailwind/clip.mp4'))).toEqual(['content']);
    });

    it('routes each recipe to the smallest set of tasks that reads it', () => {
      expect(tasks(path.join(root, 'packages/content-enhancements/src/enhance-tables.ts'))).toEqual(
        ['enhancements'],
      );
      expect(tasks(path.join(root, 'packages/scripts/content-enhancements-build.ts'))).toEqual([
        'enhancements',
      ]);
      for (const file of [
        'tailwind-playground.css',
        'playgrounds-build.ts',
        'playground-document.ts',
      ]) {
        expect(tasks(path.join(root, 'packages/scripts', file))).toEqual(['playgrounds']);
      }
      expect(tasks(path.join(root, 'packages/scripts/open-graph/template.ts'))).toEqual([
        'open-graph',
      ]);
      expect(tasks(path.join(root, 'packages/scripts/open-graph-build.ts'))).toEqual([
        'open-graph',
      ]);
      expect(tasks(path.join(root, 'packages/scripts/content-repository/markdown.ts'))).toEqual([
        'content',
        'playgrounds',
        'open-graph',
      ]);
      expect(tasks(path.join(root, 'packages/utilities/tailwind-playground-metadata.ts'))).toEqual([
        'content',
        'playgrounds',
        'open-graph',
      ]);
      expect(tasks(path.join(root, 'packages/markdown/src/remark-callouts.ts'))).toEqual([
        'content',
        'playgrounds',
      ]);
    });

    it('rebuilds everything when a shared build input changes', () => {
      for (const file of [
        'packages/scripts/build-artifacts.ts',
        'bun.lock',
        'packages/scripts/content-paths.ts',
      ]) {
        expect(tasks(path.join(root, file))).toEqual([
          'content',
          'playgrounds',
          'open-graph',
          'enhancements',
        ]);
      }
    });

    it('ignores an edit to a static file but rebuilds content when one is added or removed', () => {
      const stylesheet = path.join(root, 'applications/website/static/robots.txt');
      expect(tasks(stylesheet, 'change')).toEqual([]);
      expect(tasks(stylesheet, 'add')).toEqual(['content']);
      expect(tasks(stylesheet, 'unlink')).toEqual(['content']);
    });

    it('treats a removed directory like the files it held', () => {
      expect(tasks(path.join(root, 'courses/tailwind'), 'unlinkDir')).toEqual([
        'content',
        'playgrounds',
        'open-graph',
      ]);
      expect(
        tasks(path.join(root, 'packages/content-enhancements/src/tables'), 'unlinkDir'),
      ).toEqual(['enhancements']);
      expect(tasks(path.join(root, 'packages/scripts/content-repository'), 'unlinkDir')).toEqual([
        'content',
        'playgrounds',
        'open-graph',
      ]);
      expect(tasks(path.join(root, 'elsewhere'), 'unlinkDir')).toEqual([]);
    });

    it('does not mistake a directory change for a markdown file', () => {
      expect(tasks(path.join(root, 'courses/tailwind'), 'change')).toEqual([]);
    });

    it('ignores files that merely share a prefix with a watched path', () => {
      expect(tasks(path.join(root, 'courses-extra/example.md'))).toEqual([]);
    });
  });

  it('rebuilds content when a content directory is removed', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          return makeChild(() => {});
        },
      },
      server,
    );

    server.watcher.emit('unlinkDir' satisfies ServerEventName, '/workspace/courses/old-course');
    await waitForTimer();

    expect(events).toEqual(['/content-build.ts']);
  });

  it('leaves an edited static file to Vite and runs nothing', async () => {
    const commands: CommandRecord[] = [];
    const server = makeServer();
    const plugin = configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        existenceDependency: '/workspace/applications/website/static',
        spawnProcess: (command, args) => {
          commands.push({ command, arguments: args });
          return makeChild(() => {});
        },
      },
      server,
    );
    const staticFile = '/workspace/applications/website/static/robots.txt';

    server.watcher.emit('change' satisfies ServerEventName, staticFile);
    await waitForTimer();
    expect(commands).toEqual([]);
    expect(plugin.hotUpdate.handler({ file: staticFile, type: 'update' } as never)).toBe(undefined);

    server.watcher.emit('add' satisfies ServerEventName, staticFile);
    await waitForTimer();
    expect(commands).toEqual([{ command: 'bun', arguments: ['run', '/content-build.ts'] }]);
  });

  it('skips the playgrounds task for a media edit and for an unrelated Open Graph input', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];
    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/figure.png');
    await waitForTimer();
    children[0]?.emit('exit', 0);
    expect(events).toEqual(['/content-build.ts', 'invalidate', 'reload']);

    server.watcher.emit(
      'change' satisfies ServerEventName,
      '/workspace/packages/scripts/open-graph/template.ts',
    );
    await waitForTimer();
    children[1]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      'invalidate',
      'reload',
      '/open-graph-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  it('runs Open Graph generation after content and before the reload on a markdown edit', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];
    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForTimer();
    for (const child of [0, 1, 2]) {
      children[child]?.emit('exit', 0);
    }

    expect(events).toEqual([
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  it('watches every source and dependency path, replacing the separate watcher plugin', () => {
    const added: string[] = [];
    const server = makeServer();
    server.watcher.add = (paths) => added.push(...[paths].flat());

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        openGraphDependencyPath: '/workspace/packages/scripts/open-graph',
        existenceDependency: '/workspace/applications/website/static',
        additionalDependency: '/workspace/packages/markdown/src',
      },
      server,
    );

    expect(added.sort()).toEqual(
      [
        '/workspace/courses',
        '/workspace/packages/scripts/content-repository',
        '/workspace/packages/content-enhancements/src',
        '/workspace/packages/scripts/content-enhancements-build.ts',
        '/workspace/packages/scripts/playgrounds-build.ts',
        '/workspace/packages/scripts/build-artifacts.ts',
        '/workspace/packages/scripts/open-graph',
        '/workspace/applications/website/static',
        '/workspace/packages/markdown/src',
      ].sort(),
    );
  });

  it('does not reload stale content after a failed prerequisite and queued enhancement', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForTimer();
    expect(events).toEqual(['/content-build.ts']);

    server.watcher.emit(
      'change' satisfies ServerEventName,
      '/workspace/packages/content-enhancements/src/enhance-tables.ts',
    );
    await waitForTimer();
    children[0]?.emit('exit', 1);
    expect(events).toEqual(['/content-build.ts', '/content-enhancements-build.ts']);

    children[1]?.emit('exit', 0);
    expect(events).toEqual(['/content-build.ts', '/content-enhancements-build.ts']);

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForTimer();
    expect(events).toEqual([
      '/content-build.ts',
      '/content-enhancements-build.ts',
      '/content-build.ts',
    ]);

    children[2]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/content-enhancements-build.ts',
      '/content-build.ts',
      '/playgrounds-build.ts',
    ]);

    children[3]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/content-enhancements-build.ts',
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
    ]);

    children[4]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/content-enhancements-build.ts',
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  it('retains skipped tasks until every stale output has successfully rebuilt', async () => {
    const events: string[] = [];
    const server = makeServer(events);
    const children: FakeChildProcess[] = [];

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (_command, args) => {
          events.push(args[1] ?? 'missing-script');
          const child = makeChild(() => {});
          children.push(child);
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change', '/workspace/packages/scripts/build-artifacts.ts');
    await waitForTimer();
    children[0]?.emit('exit', 1);

    server.watcher.emit('change', '/workspace/courses/example.md');
    await waitForTimer();
    children[1]?.emit('exit', 0);
    children[2]?.emit('exit', 0);
    children[3]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
    ]);

    server.watcher.emit('change', '/workspace/packages/content-enhancements/src/enhance-tables.ts');
    await waitForTimer();
    children[4]?.emit('exit', 0);
    expect(events).toEqual([
      '/content-build.ts',
      '/content-build.ts',
      '/playgrounds-build.ts',
      '/open-graph-build.ts',
      '/content-enhancements-build.ts',
      'invalidate',
      'reload',
    ]);
  });

  it('removes watcher handlers, clears pending work, and kills the owned child on server close', async () => {
    const server = makeServer();
    const commands: CommandRecord[] = [];
    let killed = false;
    let child: FakeChildProcess | undefined;

    configurePlugin(
      {
        contentDirectory: '/workspace/courses',
        contentDependencyPath: '/workspace/packages/scripts/content-repository',
        enhancementDirectory: '/workspace/packages/content-enhancements/src',
        enhancementDependencyPath: '/workspace/packages/scripts/content-enhancements-build.ts',
        playgroundDependencyPath: '/workspace/packages/scripts/playgrounds-build.ts',
        sharedBuildDependencyPath: '/workspace/packages/scripts/build-artifacts.ts',
        spawnProcess: (command, args) => {
          commands.push({ command, arguments: args });
          child = makeChild(() => {
            killed = true;
          });
          return child;
        },
      },
      server,
    );

    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/example.md');
    await waitForTimer();
    expect(commands).toHaveLength(1);
    expect(commands[0]).toEqual({ command: 'bun', arguments: ['run', '/content-build.ts'] });

    server.watcher.emit(
      'change' satisfies ServerEventName,
      '/workspace/packages/scripts/build-artifacts.ts',
    );
    server.httpServer.emit('close');
    expect(killed).toBe(true);

    child?.emit('exit', 0);
    server.watcher.emit('change' satisfies ServerEventName, '/workspace/courses/another.md');
    await waitForTimer();

    expect(commands).toHaveLength(1);
    expect(server.watcher.listenerCount('change')).toBe(0);
  });

  it('lists frontmatter as a content dependency and content-paths as a shared one', () => {
    const paths = contentDevelopmentPaths('/workspace');

    expect(paths.contentDependencyPaths).toContain('/workspace/packages/utilities/frontmatter.ts');
    expect(paths.contentDependencyPaths).toContain(
      '/workspace/packages/scripts/content-metadata.ts',
    );
    expect(paths.contentDependencyPaths).toContain('/workspace/packages/utilities/routes.ts');
    expect(paths.contentDependencyPaths).toContain(
      '/workspace/packages/utilities/write-formatted-json.ts',
    );
    expect(paths.contentDependencyPaths).not.toContain(
      '/workspace/packages/scripts/content-paths.ts',
    );
    expect(paths.sharedBuildDependencyPaths).toContain(
      '/workspace/packages/scripts/content-paths.ts',
    );
    expect(paths.contentBuildScriptPath).toBe('/workspace/packages/scripts/content-build.ts');
    expect(paths.contentEnhancementsBuildHashPath).toBe(
      '/workspace/applications/website/.generated/content-enhancements/.build-hash',
    );
  });
});
