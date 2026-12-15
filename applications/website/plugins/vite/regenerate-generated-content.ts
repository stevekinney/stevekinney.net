import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import type { HotUpdateOptions, PluginOption } from 'vite';

type BuildTask = 'content' | 'playgrounds' | 'open-graph' | 'enhancements';
type SpawnProcess = typeof spawn;
/** The watcher events that can change what a build produces. */
type WatchEvent = 'add' | 'change' | 'unlink' | 'unlinkDir';

type RegenerateGeneratedContentOptions = {
  /** Rebuilds content and playgrounds on any change, such as the markdown pipeline's sources. */
  additionalDependencies?: readonly string[];
  /**
   * Inputs the content build only checks for existence (for example, a link's target under
   * `static/`). Adding or removing one rebuilds content; editing one does nothing.
   */
  existenceDependencies?: readonly string[];
  contentBuildScriptPath: string;
  playgroundsBuildScriptPath: string;
  openGraphBuildScriptPath: string;
  contentEnhancementsBuildScriptPath: string;
  workingDirectory: string;
  contentDirectories: readonly string[];
  contentDependencyPaths: readonly string[];
  enhancementSourceDirectories: readonly string[];
  enhancementDependencyPaths: readonly string[];
  playgroundDependencyPaths: readonly string[];
  openGraphDependencyPaths: readonly string[];
  sharedBuildDependencyPaths: readonly string[];
  debounceMs?: number;
  spawnProcess?: SpawnProcess;
};

/** Content runs first: playgrounds and Open Graph images both read what it generates. */
const orderedTasks: BuildTask[] = ['content', 'playgrounds', 'open-graph', 'enhancements'];

const isInsideAny = (absolutePath: string, roots: readonly string[]): boolean =>
  roots.some((root) => absolutePath === root || absolutePath.startsWith(root + path.sep));

const orderTasks = (tasks: Iterable<BuildTask>): BuildTask[] => {
  const taskSet = new Set(tasks);
  return orderedTasks.filter((task) => taskSet.has(task));
};

const normalizePaths = (paths: readonly string[]): string[] =>
  paths.map((value) => path.resolve(value));

const markdownPattern = /\.(md|toml)$/i;
const mediaPattern = /\.(png|jpe?g|gif|svg|webp|avif|mp4|webm|ogv|mp3|wav|ogg|m4a|flac|pdf)$/i;

const tasksForChangedPath = (
  changedPath: string,
  options: {
    contentRoots: readonly string[];
    contentDependencies: readonly string[];
    enhancementRoots: readonly string[];
    enhancementDependencies: readonly string[];
    playgroundDependencies: readonly string[];
    openGraphDependencies?: readonly string[];
    sharedBuildDependencies: readonly string[];
    additionalDependencies?: readonly string[];
    existenceDependencies?: readonly string[];
  },
  event: WatchEvent = 'change',
): BuildTask[] => {
  const absolutePath = path.resolve(changedPath);
  // A removed directory takes its files with it, and the watcher may not report each one.
  const isDirectory = event === 'unlinkDir';
  const hasExtension = (pattern: RegExp): boolean => isDirectory || pattern.test(absolutePath);

  if (isInsideAny(absolutePath, options.contentRoots)) {
    // Titles and descriptions come from the markdown and feed the Open Graph images.
    if (hasExtension(markdownPattern)) return ['content', 'playgrounds', 'open-graph'];
    // A media file changes what content links to, never the text a playground or card is built from.
    if (hasExtension(mediaPattern)) return ['content'];
  }

  if (isInsideAny(absolutePath, options.contentDependencies)) {
    return ['content', 'playgrounds', 'open-graph'];
  }

  if (isInsideAny(absolutePath, options.additionalDependencies ?? [])) {
    return ['content', 'playgrounds'];
  }

  if (event !== 'change' && isInsideAny(absolutePath, options.existenceDependencies ?? [])) {
    return ['content'];
  }

  if (isInsideAny(absolutePath, options.sharedBuildDependencies)) {
    return ['content', 'playgrounds', 'open-graph', 'enhancements'];
  }

  if (isInsideAny(absolutePath, options.playgroundDependencies)) {
    return ['playgrounds'];
  }

  if (isInsideAny(absolutePath, options.openGraphDependencies ?? [])) {
    return ['open-graph'];
  }

  if (
    (hasExtension(/\.(ts|css)$/i) && isInsideAny(absolutePath, options.enhancementRoots)) ||
    isInsideAny(absolutePath, options.enhancementDependencies)
  ) {
    return ['enhancements'];
  }

  return [];
};

/**
 * Re-runs the smallest generated-content build chain for the changed source,
 * serialising rebuilds so rapid saves collapse into one follow-up run.
 */
export function regenerateGeneratedContent(
  options: RegenerateGeneratedContentOptions,
): PluginOption {
  const contentRoots = normalizePaths(options.contentDirectories);
  const contentDependencies = normalizePaths(options.contentDependencyPaths);
  const enhancementRoots = normalizePaths(options.enhancementSourceDirectories);
  const enhancementDependencies = normalizePaths(options.enhancementDependencyPaths);
  const playgroundDependencies = normalizePaths(options.playgroundDependencyPaths);
  const sharedBuildDependencies = normalizePaths(options.sharedBuildDependencyPaths);
  const openGraphDependencies = normalizePaths(options.openGraphDependencyPaths);
  const additionalDependencies = normalizePaths(options.additionalDependencies ?? []);
  const existenceDependencies = normalizePaths(options.existenceDependencies ?? []);
  const spawnProcess = options.spawnProcess ?? spawn;

  const getTasks = (changedPath: string, event: WatchEvent): BuildTask[] =>
    tasksForChangedPath(
      changedPath,
      {
        contentRoots,
        contentDependencies,
        enhancementRoots,
        enhancementDependencies,
        playgroundDependencies,
        openGraphDependencies,
        sharedBuildDependencies,
        additionalDependencies,
        existenceDependencies,
      },
      event,
    );

  const commandByTask: Record<BuildTask, readonly string[]> = {
    content: ['run', options.contentBuildScriptPath],
    enhancements: ['run', options.contentEnhancementsBuildScriptPath],
    playgrounds: ['run', options.playgroundsBuildScriptPath, '--development'],
    // Hash-cached: an image whose title and description are unchanged is never rendered again.
    'open-graph': ['run', options.openGraphBuildScriptPath],
  };

  const hotUpdateEvents = { create: 'add', update: 'change', delete: 'unlink' } as const;

  return {
    name: 'regenerate-generated-content',
    hotUpdate: {
      order: 'pre',
      handler(context: HotUpdateOptions) {
        if (getTasks(context.file, hotUpdateEvents[context.type]).length > 0) return [];
      },
    },
    configureServer(server) {
      let isRunning = false;
      let isClosed = false;
      let activeChild: ChildProcess | undefined;
      let pendingTasks = new Set<BuildTask>();
      let staleTasks = new Set<BuildTask>();
      let debounceTimer: ReturnType<typeof setTimeout> | undefined;
      let debouncedTasks = new Set<BuildTask>();

      const takeQueuedTasks = (): BuildTask[] => {
        clearTimeout(debounceTimer);
        debounceTimer = undefined;
        const queuedTasks = new Set([...pendingTasks, ...debouncedTasks]);
        pendingTasks = new Set();
        debouncedTasks = new Set();
        return orderTasks(queuedTasks);
      };

      const runTasks = (tasks: BuildTask[]): void => {
        if (isClosed || tasks.length === 0) return;
        if (isRunning) {
          for (const task of tasks) pendingTasks.add(task);
          return;
        }

        isRunning = true;
        const task = tasks[0];
        activeChild = spawnProcess('bun', commandByTask[task], {
          cwd: options.workingDirectory,
          // Resolve HEAD for this rebuild; the persistent parent retains its startup revision.
          env: { ...process.env, CONTENT_GIT_REVISION: 'HEAD' },
          stdio: 'inherit',
        });
        let childFinished = false;

        const finish = (success: boolean, reason?: string): void => {
          if (childFinished || isClosed) return;
          childFinished = true;
          activeChild = undefined;
          isRunning = false;

          if (!success) {
            // The failed task and every skipped task must recover before publication.
            for (const staleTask of tasks) staleTasks.add(staleTask);
            server.config.logger.error(
              reason
                ? `Generated ${task} rebuild failed: ${reason}`
                : `Generated ${task} rebuild failed.`,
            );
          } else {
            staleTasks.delete(task);
          }

          const remainingTasks = success ? tasks.slice(1) : [];
          if (remainingTasks.length > 0) {
            runTasks(remainingTasks);
            return;
          }

          const followUpTasks = takeQueuedTasks();
          if (followUpTasks.length > 0) {
            runTasks(followUpTasks);
            return;
          }

          if (success && staleTasks.size === 0) {
            server.moduleGraph.invalidateAll();
            server.ws.send({ type: 'full-reload' });
          }
        };

        activeChild.on('exit', (code) => finish(code === 0));
        activeChild.on('error', (error) => finish(false, error.message));
      };

      const debounceMs = options.debounceMs ?? 150;

      const handlers = new Map<WatchEvent, (filePath: string) => void>();

      const handleChange = (event: WatchEvent, filePath: string): void => {
        if (isClosed) return;
        const tasks = getTasks(filePath, event);
        if (tasks.length === 0) return;

        for (const task of tasks) debouncedTasks.add(task);
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (isClosed) return;
          const tasksToRun = orderTasks(debouncedTasks);
          debouncedTasks = new Set();
          debounceTimer = undefined;
          runTasks(tasksToRun);
        }, debounceMs);
      };

      const cleanup = (): void => {
        isClosed = true;
        clearTimeout(debounceTimer);
        debounceTimer = undefined;
        pendingTasks = new Set();
        staleTasks = new Set();
        debouncedTasks = new Set();
        for (const [event, handler] of handlers) server.watcher.off(event, handler);
        handlers.clear();
        activeChild?.kill();
        activeChild = undefined;
        isRunning = false;
      };

      for (const event of ['add', 'change', 'unlink', 'unlinkDir'] as const) {
        const handler = (filePath: string): void => handleChange(event, filePath);
        handlers.set(event, handler);
        server.watcher.on(event, handler);
      }

      // Vite's watcher disables globbing, so these are literal paths; a directory is watched
      // recursively. Paths outside the application root are not watched unless added here.
      server.watcher.add(
        [
          contentRoots,
          additionalDependencies,
          existenceDependencies,
          contentDependencies,
          enhancementRoots,
          enhancementDependencies,
          playgroundDependencies,
          openGraphDependencies,
          sharedBuildDependencies,
        ].flat(),
      );
      server.httpServer?.once('close', cleanup);
    },
  };
}

export const __testing = { orderTasks, tasksForChangedPath };
