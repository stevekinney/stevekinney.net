import { describe, expect, it } from 'vitest';

import { evaluateReadout } from './readout-verdict';
import { sampleReadout } from './sample-readout';

const header = (used: number, total: number): string => `claude-opus-5 · ${used}k/${total}k tokens`;

describe('evaluateReadout', () => {
  it('asks for a paste when the box is empty', () => {
    const { status, verdict } = evaluateReadout('   ');

    expect(status).toBe('empty');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.headline).toContain('Paste your /context output');
  });

  it('says when the text is not a readout, or has no header', () => {
    expect(evaluateReadout('hello world')).toMatchObject({
      status: 'no-category-rows',
      verdict: { headline: 'No category rows found.', tone: 'caution' },
    });
    expect(evaluateReadout('Messages: 40k tokens')).toMatchObject({
      status: 'no-header',
      verdict: { tone: 'caution' },
    });
  });

  it('states what is free and calls it good when most of the window is open', () => {
    const { status, verdict } = evaluateReadout(
      `${header(190, 1000)}\nSystem prompt: 18k tokens\nMessages: 40k tokens\nFree space: 810k\nAutocompact buffer: 112k tokens`,
    );

    expect(status).toBe('ok');
    expect(verdict.tone).toBe('good');
    expect(verdict.headline).toContain('leaves');
    expect(verdict.detail).toContain('The readout itself says 810K free');
    expect(verdict.detail).toContain('largest row is Messages at 40K');
    expect(verdict.steps).toEqual([expect.stringContaining('Nothing stands out')]);
  });

  it('names the MCP tools row and what tool search would return', () => {
    const { verdict } = evaluateReadout(`${header(100, 1000)}\nMCP tools: 90k tokens`);

    expect(verdict.steps?.[0]).toContain('MCP tools hold 90K');
    expect(verdict.steps?.[0]).toContain('about 82K');
  });

  it('gives no tool-search step without an MCP row, or with a small one', () => {
    const none = evaluateReadout(`${header(60, 1000)}\nSystem tools: 12.5k tokens`);
    const small = evaluateReadout(`${header(60, 1000)}\nMCP tools: 6k tokens`);

    expect(none.verdict.steps?.join(' ')).not.toContain('tool search');
    expect(small.verdict.steps?.join(' ')).not.toContain('tool search');
  });

  it('flags history that has grown large', () => {
    const { verdict } = evaluateReadout(`${header(600, 1000)}\nMessages: 600k tokens`);

    expect(verdict.steps?.[0]).toContain('History is 60% of the window');
  });

  it('calls a window that is over-committed a problem', () => {
    const { verdict } = evaluateReadout(`${header(90, 100)}\nMessages: 150k tokens`);

    expect(verdict.tone).toBe('problem');
    expect(verdict.steps?.[0]).toContain('Compact or clear');
  });

  it('does not tell you to compact when instructions are the problem', () => {
    const { verdict } = evaluateReadout(
      `${header(171, 200)}\nSystem prompt: 170k tokens\nMessages: 1k tokens`,
    );

    expect(verdict.tone).toBe('problem');
    expect(verdict.steps?.[0]).toContain('Instructions is the largest resident row');
    expect(verdict.steps?.[0]).not.toContain('no room is left');
    expect(verdict.steps?.[0]).not.toMatch(/^Compact or clear/);
    expect(verdict.steps?.[0]).toContain('compacting it will not make enough room');
  });

  it('does not rule out compacting when history is larger than the shortfall', () => {
    const { verdict } = evaluateReadout(
      `${header(180, 200)}\nSystem prompt: 110k tokens\nMessages: 70k tokens`,
    );

    expect(verdict.tone).toBe('problem');
    expect(verdict.steps?.[0]).toContain('Instructions is the largest resident row');
    expect(verdict.steps?.[0]).toContain('History holds 70K, more than the 12K');
    expect(verdict.steps?.[0]).toContain('compacting or clearing it can make room too');
    expect(verdict.steps?.[0]).not.toContain('will not make');
  });

  it('calls a nearly full window worth a look', () => {
    const { verdict } = evaluateReadout(`${header(800, 1000)}\nMessages: 750k tokens`);

    expect(verdict.tone).toBe('caution');
  });

  it('does not count a deferred row as the largest', () => {
    const { verdict } = evaluateReadout(
      `${header(60, 1000)}\nSystem tools (deferred): 200k tokens\nMessages: 40k tokens`,
    );

    expect(verdict.detail).toContain('largest row is Messages');
  });

  it('reads the sample as a result with a tool-search step', () => {
    const { status, yours, verdict } = evaluateReadout(sampleReadout);

    expect(status).toBe('ok');
    expect(yours?.tools).toBe(102_500);
    expect(verdict.tone).toBe('good');
    expect(verdict.steps?.[0]).toContain('MCP tools hold 90K');
  });
});
