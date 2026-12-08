import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ModelContext, ModelContextTool } from './model-context';
import { defineTool, registerTools, toModelContextTool, toModelContextTools } from './tools';

const options = { signal: new AbortController().signal };

const double = defineTool({
  name: 'double',
  title: 'Double a number',
  description: 'Doubles a number and returns the result.',
  input: z.object({ value: z.number().int().describe('The number to double.') }),
  readOnly: true,
  run: ({ value }) => ({ result: value * 2 }),
});

describe('toModelContextTool', () => {
  it('prefixes the name with the slug and carries the schema and annotations', () => {
    const tool = toModelContextTool('model-calculator', double);

    expect(tool.name).toBe('model_calculator_double');
    expect(tool.title).toBe('Double a number');
    expect(tool.annotations).toEqual({ readOnlyHint: true, untrustedContentHint: false });
    expect(tool.inputSchema).toMatchObject({
      type: 'object',
      properties: { value: { type: 'integer', description: 'The number to double.' } },
      required: ['value'],
    });
  });

  it('runs the tool with input that fits the schema', async () => {
    const tool = toModelContextTool('model-calculator', double);

    await expect(tool.execute({ value: 4 }, options)).resolves.toEqual({ result: 8 });
  });

  it('answers with the problem, and does not run, when the input does not fit', async () => {
    const run = vi.fn();
    const tool = toModelContextTool('model-calculator', { ...double, run });

    const answer = await tool.execute({ value: 'four' }, options);

    expect(answer).toMatchObject({ ok: false });
    expect((answer as { error: string }).error).toContain('value');
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a name the report does not allow, and an empty description', () => {
    expect(() => toModelContextTool('model-calculator', { ...double, name: 'two words' })).toThrow(
      'not a valid WebMCP tool name',
    );
    expect(() => toModelContextTool('model-calculator', { ...double, description: ' ' })).toThrow(
      'needs a description',
    );
  });
});

describe('toModelContextTools', () => {
  it('refuses two tools with one name', () => {
    expect(() => toModelContextTools('model-calculator', [double, double])).toThrow(
      'defined twice',
    );
  });
});

describe('registerTools', () => {
  it('registers every tool with the signal that unregisters it', async () => {
    const registered: ModelContextTool[] = [];
    const signals: (AbortSignal | undefined)[] = [];
    const context: ModelContext = {
      registerTool: async (tool, registerOptions) => {
        registered.push(tool);
        signals.push(registerOptions?.signal);
      },
    };
    const controller = new AbortController();

    await registerTools(context, 'model-calculator', [double], controller.signal);

    expect(registered.map((tool) => tool.name)).toEqual(['model_calculator_double']);
    expect(signals).toEqual([controller.signal]);
  });

  it('reports a tool the browser refuses without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const context: ModelContext = {
      registerTool: () => Promise.reject(new DOMException('duplicate', 'InvalidStateError')),
    };

    await expect(
      registerTools(context, 'model-calculator', [double], new AbortController().signal),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();

    warn.mockRestore();
  });

  it('registers nothing once the page has been left', async () => {
    const registerTool = vi.fn(() => Promise.resolve());
    const controller = new AbortController();
    controller.abort();

    await registerTools({ registerTool }, 'model-calculator', [double], controller.signal);

    expect(registerTool).not.toHaveBeenCalled();
  });
});
