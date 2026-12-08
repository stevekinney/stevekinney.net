import type { Page } from '@playwright/test';

/** A registered tool, as an agent listing the page's tools would see it. */
export type ListedTool = {
  name: string;
  title: string | null;
  description: string;
  inputSchema: Record<string, unknown> | null;
  annotations: Record<string, boolean> | null;
};

type FakeModelContext = {
  registerTool: (
    tool: Record<string, unknown>,
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
  listTools: () => ListedTool[];
  callTool: (name: string, input: object) => Promise<string>;
  refusals: string[];
};

/**
 * Gives the page a `document.modelContext` before any of its scripts run. No
 * browser Playwright drives ships WebMCP, so this stands in for one. It follows
 * the registration steps of the WebMCP Draft Community Group Report of
 * 4 December 2026, not the site's own helper: it refuses a name outside 1 to
 * 128 of ASCII letters, digits, `_`, `-`, and `.`, an empty description, and a
 * name already registered, and it unregisters a tool when its signal aborts.
 * Calling a tool answers with the JSON string of what `execute` resolved to,
 * as `executeTool()` does.
 */
export const installModelContext = (page: Page): Promise<void> =>
  page.addInitScript(() => {
    const tools = new Map<string, Record<string, unknown>>();
    const refusals: string[] = [];

    const refuse = (message: string): Promise<never> => {
      refusals.push(message);

      return Promise.reject(new DOMException(message, 'InvalidStateError'));
    };

    const context: FakeModelContext = {
      refusals,
      registerTool: (tool, options) => {
        const name = tool.name;

        if (typeof name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(name)) {
          return refuse(`invalid name: ${String(name)}`);
        }
        if (typeof tool.description !== 'string' || tool.description === '') {
          return refuse(`empty description: ${name}`);
        }
        if (typeof tool.execute !== 'function') return refuse(`no execute callback: ${name}`);
        if (tool.inputSchema !== undefined && typeof tool.inputSchema !== 'object') {
          return Promise.reject(new TypeError(`inputSchema is not an object: ${name}`));
        }
        if (tools.has(name)) return refuse(`duplicate name: ${name}`);
        if (options?.signal?.aborted) return Promise.reject(options.signal.reason);

        tools.set(name, tool);
        options?.signal?.addEventListener('abort', () => tools.delete(name), { once: true });

        return Promise.resolve();
      },
      listTools: () =>
        [...tools.values()].map((tool) => ({
          name: tool.name as string,
          title: (tool.title as string | undefined) ?? null,
          description: tool.description as string,
          inputSchema: (tool.inputSchema as Record<string, unknown> | undefined) ?? null,
          annotations: (tool.annotations as Record<string, boolean> | undefined) ?? null,
        })),
      callTool: async (name, input) => {
        const tool = tools.get(name);
        if (!tool) throw new DOMException(`no tool named ${name}`, 'NotFoundError');

        const execute = tool.execute as (input: object, options: object) => Promise<unknown>;
        const result = await execute(input, { signal: new AbortController().signal });

        return JSON.stringify(result);
      },
    };

    Object.defineProperty(document, 'modelContext', { value: context, configurable: true });
  });

type WithModelContext = { modelContext: FakeModelContext };

/** The tools the page has registered right now. */
export const listTools = (page: Page): Promise<ListedTool[]> =>
  page.evaluate(() => (document as unknown as WithModelContext).modelContext.listTools());

/** Registrations the fake refused, each with its reason. A correct page has none. */
export const toolRefusals = (page: Page): Promise<string[]> =>
  page.evaluate(() => (document as unknown as WithModelContext).modelContext.refusals);

/** Calls a tool the way an agent would, and parses the JSON string it answers with. */
export const callTool = async <Result = unknown>(
  page: Page,
  name: string,
  input: object = {},
): Promise<Result> => {
  const answer = await page.evaluate(
    ([toolName, toolInput]) =>
      (document as unknown as WithModelContext).modelContext.callTool(toolName, toolInput),
    [name, input] as [string, object],
  );

  return JSON.parse(answer) as Result;
};
