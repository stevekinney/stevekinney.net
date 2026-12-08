import { findModelContext } from './model-context';
import type { ExperimentTool } from './tools';

/**
 * Offers an experiment's tools to an agent in the browser, and returns the
 * function that takes them away again. Call it from `onMount` and return what
 * it returns, so leaving the page unregisters the tools.
 *
 * `load` should import the experiment's tool definitions. Nothing is imported
 * in a browser without WebMCP, so those visitors download none of it.
 */
export const connectWebMcpTools = (
  slug: string,
  load: () => Promise<readonly ExperimentTool[]>,
): (() => void) => {
  const context = findModelContext();
  if (!context) return () => {};

  const controller = new AbortController();

  void Promise.all([import('./tools'), load()])
    .then(([{ registerTools }, tools]) => registerTools(context, slug, tools, controller.signal))
    .catch((reason: unknown) => {
      // The page works without its tools, so a failure here must not break it.
      console.warn(`WebMCP tools for ${slug} were not registered.`, reason);
    });

  return () => controller.abort();
};
