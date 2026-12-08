import { z } from 'zod';

import type { ModelContext, ModelContextTool, ToolExecuteOptions } from './model-context';

/**
 * One thing an agent can do on an experiment's page. The input is described
 * once, as a zod object: it validates what the agent sends and becomes the
 * JSON Schema the agent reads.
 */
export type ExperimentTool = {
  /** Short and snake_case, such as `set_token_counts`. The experiment's slug is added in front. */
  name: string;
  title: string;
  /** What the tool does and what it returns, written for the agent that will choose it. */
  description: string;
  input: z.ZodObject;
  /** The tool changes nothing on the page. */
  readOnly?: boolean;
  /** The result may carry text from the visitor's own files. */
  untrustedContent?: boolean;
  /** Receives input that already passed `input`. Returns something JSON can hold. */
  run: (input: never, options: ToolExecuteOptions) => unknown;
};

/** Defines a tool with `run`'s input typed from its schema. */
export const defineTool = <Schema extends z.ZodObject>(tool: {
  name: string;
  title: string;
  description: string;
  input: Schema;
  readOnly?: boolean;
  untrustedContent?: boolean;
  run: (input: z.output<Schema>, options: ToolExecuteOptions) => unknown;
}): ExperimentTool => tool as ExperimentTool;

/** What a tool answers when the agent's input doesn't fit its schema, so the agent can fix it. */
export type InvalidInput = { ok: false; error: string };

/** A registered name: the slug with underscores, then the tool's own name. */
export const toolName = (slug: string, name: string): string =>
  `${slug.replaceAll('-', '_')}_${name}`;

/** The report's rule for a name: 1 to 128 of ASCII letters, digits, `_`, `-`, and `.`. */
const VALID_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

const describeIssues = (error: z.ZodError): string =>
  error.issues
    .map((issue) => {
      const path = issue.path.join('.');

      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');

/** Turns an experiment's tool into the dictionary `registerTool` takes. */
export const toModelContextTool = (slug: string, tool: ExperimentTool): ModelContextTool => {
  const name = toolName(slug, tool.name);

  if (!VALID_NAME.test(name)) throw new Error(`"${name}" is not a valid WebMCP tool name.`);
  if (tool.description.trim() === '') throw new Error(`The tool "${name}" needs a description.`);

  return {
    name,
    title: tool.title,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input),
    annotations: {
      readOnlyHint: tool.readOnly ?? false,
      untrustedContentHint: tool.untrustedContent ?? false,
    },
    execute: async (input, options) => {
      const parsed = tool.input.safeParse(input ?? {});

      if (!parsed.success) {
        return { ok: false, error: describeIssues(parsed.error) } satisfies InvalidInput;
      }

      return (tool.run as (input: unknown, options: ToolExecuteOptions) => unknown)(
        parsed.data,
        options,
      );
    },
  };
};

/** Every tool's dictionary, or an error naming the first name used twice. */
export const toModelContextTools = (
  slug: string,
  tools: readonly ExperimentTool[],
): ModelContextTool[] => {
  const seen = new Set<string>();

  return tools.map((tool) => {
    const registration = toModelContextTool(slug, tool);

    if (seen.has(registration.name)) {
      throw new Error(`The tool "${registration.name}" is defined twice.`);
    }
    seen.add(registration.name);

    return registration;
  });
};

/** Registers every tool until `signal` aborts. A tool the browser refuses is reported, not thrown. */
export const registerTools = async (
  context: ModelContext,
  slug: string,
  tools: readonly ExperimentTool[],
  signal: AbortSignal,
): Promise<void> => {
  await Promise.all(
    toModelContextTools(slug, tools).map(async (tool) => {
      if (signal.aborted) return;

      try {
        await context.registerTool(tool, { signal });
      } catch (reason) {
        // Leaving the page aborts the signal, which rejects a registration still in flight.
        if (!signal.aborted) console.warn(`WebMCP refused the tool ${tool.name}.`, reason);
      }
    }),
  );
};
