import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * What every image command shares: where the repository and its manifest are, which Markdown the
 * commands scan for references, and how they bound their concurrency. The commands themselves stay
 * separate; each has its own exit codes and output.
 */

export const REPOSITORY_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
export const MANIFEST_PATH = path.resolve(REPOSITORY_ROOT, 'image-manifest.json');
export const MARKDOWN_PATTERNS = ['writing/**/*.md', 'courses/**/*.md', 'projects/**/*.md'];

/** Run an async function over items with at most `limit` running at once, keeping their order. */
export const mapWithConcurrency = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = [];
  let index = 0;

  const next = async (): Promise<void> => {
    while (index < items.length) {
      const currentIndex = index++;
      results[currentIndex] = await fn(items[currentIndex]);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
  return results;
};
