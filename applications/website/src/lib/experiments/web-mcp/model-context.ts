/**
 * The part of WebMCP these pages use, as the Draft Community Group Report of
 * 4 December 2026 defines it: a page registers tools on
 * `document.modelContext`, and an agent in the browser lists and calls them.
 * A tool is unregistered by aborting the signal it was registered with.
 */

export type ToolAnnotations = {
  /** The tool only reads. It changes nothing on the page. */
  readOnlyHint?: boolean;
  /** The result may carry text the page did not write, such as a visitor's files. */
  untrustedContentHint?: boolean;
  consequentialHint?: boolean;
};

export type ToolExecuteOptions = { signal: AbortSignal };

export type ModelContextTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema?: object;
  annotations?: ToolAnnotations;
  execute: (input: object, options: ToolExecuteOptions) => Promise<unknown>;
};

export type ModelContext = {
  registerTool: (tool: ModelContextTool, options?: { signal?: AbortSignal }) => Promise<void>;
};

/**
 * The browser's model context, or `null` where WebMCP isn't available. The
 * report puts it on `document`. Earlier drafts put it on `navigator`, and some
 * hosts still do.
 */
export const findModelContext = (): ModelContext | null => {
  if (typeof document === 'undefined') return null;

  const candidates: unknown[] = [
    (document as { modelContext?: unknown }).modelContext,
    (navigator as { modelContext?: unknown }).modelContext,
  ];

  for (const candidate of candidates) {
    if (
      typeof candidate === 'object' &&
      candidate !== null &&
      'registerTool' in candidate &&
      typeof candidate.registerTool === 'function'
    ) {
      return candidate as ModelContext;
    }
  }

  return null;
};
