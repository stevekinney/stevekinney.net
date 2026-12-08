import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { evaluateReadout } from './readout-verdict';
import { sampleReadout } from './sample-readout';
import { createWebMcpTools } from './web-mcp-tools';

type Answer = {
  verdict: {
    headline: string;
    tone: string | null;
    toneLabel: string | null;
    detail: string | null;
    steps: string[];
  };
  presets: { id: string; free: number; overBy: number }[];
  headline: { toolSearchOffFree: number; toolSearchOnFree: number };
  readout: {
    text: string;
    status: string;
    summary: string | null;
    marginMissing: boolean;
    reportedFreeSpace: number | null;
    yours: { free: number; capacity: number; claims: Record<string, number> } | null;
    deferred: { label: string; tokens: number }[];
    unrecognized: { label: string; tokens: number }[];
  };
};

const interactive = [
  'claude-opus-5 · 190k/1000k tokens (19%)',
  '⛁ System prompt: 25.5k tokens (2.6%)',
  '⛁ System tools: 12.5k tokens (1.3%)',
  '⛁ Messages: 40k tokens (4%)',
  '⛁ Free space: 810k tokens',
  '⛝ Autocompact buffer: 112k tokens',
].join('\n');

const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { text: string };
} => {
  const state = { text: '' };
  const tools = toModelContextTools(
    'usable-evidence-budget',
    createWebMcpTools({
      readout: () => state.text,
      setReadout: (text) => {
        state.text = text;
      },
      settled: () => Promise.resolve(),
    }),
  );
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `usable_evidence_budget_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

describe('usable evidence budget WebMCP tools', () => {
  it('reads the presets and the headline with no readout', async () => {
    const { call } = setUp();

    const result = (await call('get_context_budget')) as Answer;

    expect(result.presets.map((preset) => preset.id)).toEqual([
      'lean',
      'mcp-heavy',
      'tool-search',
      'deep',
      'small-window',
    ]);
    expect(result.presets.find((preset) => preset.id === 'lean')?.free).toBe(810_000);
    expect(result.headline).toMatchObject({
      toolSearchOffFree: 603_000,
      toolSearchOnFree: 775_000,
    });
    expect(result.readout).toMatchObject({ status: 'empty', yours: null, summary: null });
  });

  it('pastes a readout and answers with the Yours bar', async () => {
    const { call, state } = setUp();

    const result = (await call('set_readout', { text: interactive })) as Answer;

    expect(state.text).toBe(interactive);
    expect(result.readout.status).toBe('ok');
    expect(result.readout.yours).toMatchObject({ capacity: 1_000_000, free: 778_000 });
    expect(result.readout.reportedFreeSpace).toBe(810_000);
    expect(result.readout.summary).toContain('778K of 1M tokens free');
    expect(result.readout.marginMissing).toBe(false);
  });

  it('lists deferred and unrecognized rows without counting them', async () => {
    const { call } = setUp();

    const result = (await call('set_readout', {
      text: `${interactive}\n⛁ System tools (deferred): 20.5k tokens\n⛁ Plugin listing: 4k tokens`,
    })) as Answer;

    expect(result.readout.deferred).toEqual([{ label: 'System tools', tokens: 20_500 }]);
    expect(result.readout.unrecognized).toEqual([{ label: 'Plugin listing', tokens: 4000 }]);
    expect(result.readout.yours?.claims.tools).toBe(12_500);
  });

  it('says so when the text has no header or no rows, and adds no bar', async () => {
    const { call } = setUp();

    const noHeader = (await call('set_readout', {
      text: 'System prompt: 18k tokens\nMessages: 40k tokens',
    })) as Answer;
    expect(noHeader.readout).toMatchObject({ status: 'no-header', yours: null });

    const noRows = (await call('set_readout', { text: 'hello world' })) as Answer;
    expect(noRows.readout).toMatchObject({ status: 'no-category-rows', yours: null });
  });

  it('flags a missing compaction buffer row', async () => {
    const { call } = setUp();

    const result = (await call('set_readout', {
      text: 'claude-opus-5 · 60k/1000k tokens (6%)\n⛁ Messages: 40k tokens',
    })) as Answer;

    expect(result.readout.marginMissing).toBe(true);
  });

  it('reports a window that is over-committed', async () => {
    const { call } = setUp();

    const result = (await call('set_readout', {
      text: '90k/100k tokens (90%)\nMessages: 150k tokens',
    })) as Answer;

    expect(result.readout.yours?.free).toBeLessThan(0);
    expect(result.readout.summary).toContain('over by');
  });

  it('refuses an empty paste and clears the box with clear_readout', async () => {
    const { call, state } = setUp();

    await call('set_readout', { text: interactive });
    await expect(call('set_readout', { text: '' })).resolves.toMatchObject({ ok: false });
    expect(state.text).toBe(interactive);

    const cleared = (await call('clear_readout')) as Answer;

    expect(state.text).toBe('');
    expect(cleared.readout).toMatchObject({ status: 'empty', yours: null });
  });

  it('returns the same verdict words the page shows', async () => {
    const { call } = setUp();

    const result = (await call('set_readout', { text: sampleReadout })) as Answer;
    const { verdict } = evaluateReadout(sampleReadout);

    expect(result.verdict).toMatchObject({
      headline: verdict.headline,
      tone: 'good',
      toneLabel: 'Looks good',
      detail: verdict.detail,
      steps: verdict.steps,
    });
    expect(result.verdict.steps[0]).toContain('MCP tools hold 90K');
  });

  it('asks for a paste while the box is empty', async () => {
    const { call } = setUp();

    const result = (await call('get_context_budget')) as Answer;

    expect(result.verdict.headline).toContain('Paste your /context output');
    expect(result.verdict.tone).toBeNull();
  });

  it('loads the sample readout like the button does', async () => {
    const { call, state } = setUp();

    const result = (await call('load_sample_readout')) as Answer;

    expect(state.text).toBe(sampleReadout);
    expect(result.readout.status).toBe('ok');
    expect(result.readout.yours?.capacity).toBe(1_000_000);
  });
});
