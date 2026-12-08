import { describe, expect, it } from 'vitest';

import type { ModelPricing } from '$lib/experiments/model-pricing';
import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { buildCostVerdict } from './cost-verdict';
import { sampleSessionText } from './sample-session';
import { readSessionFiles } from './session-files';
import type { SessionUsage } from './session-usage';
import type { TokenUsage } from './token-usage';
import { createWebMcpTools } from './web-mcp-tools';
import type { ModelCalculatorPage } from './web-mcp-tools';

const models: ModelPricing[] = [
  {
    id: 'costly',
    name: 'Costly',
    provider: 'Anthropic',
    identifiers: ['costly'],
    input: 10,
    cachedInput: 1,
    output: 50,
  },
  {
    id: 'cheap',
    name: 'Cheap',
    provider: 'OpenAI',
    identifiers: ['cheap'],
    input: 1,
    cachedInput: 0.1,
    output: 2,
  },
];

const example: TokenUsage = {
  uncachedInput: 1_000_000,
  cacheRead: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  output: 1_000_000,
};

type Comparison = {
  tokenCounts: TokenUsage;
  verdict: { headline: string; tone: string | null; steps: string[] };
  models: { id: string; cost: number; usedInSession: boolean }[];
  session: { requests: number } | null;
};

const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { usage: TokenUsage; session: SessionUsage | null };
} => {
  const state: { usage: TokenUsage; session: SessionUsage | null } = {
    usage: { ...example },
    session: null,
  };
  const page: ModelCalculatorPage = {
    models,
    pricesUpdated: '2026-11-28',
    verdict: () => buildCostVerdict({ models, usage: state.usage, session: state.session }),
    usage: () => state.usage,
    session: () => state.session,
    setUsage: (usage) => {
      state.usage = usage;
    },
    showUsage: (usage) => {
      state.session = null;
      state.usage = usage;
    },
    loadSample: async () => {
      const session = await readSessionFiles([
        { file: new File([sampleSessionText], 'sample.jsonl'), path: 'sample.jsonl' },
      ]);
      state.session = session;
      state.usage = { ...session.total };
    },
    startBlank: () => {
      state.session = null;
      state.usage = { uncachedInput: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, output: 0 };
    },
    clearSession: () => {
      state.session = null;
      state.usage = { ...example };
    },
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('model-calculator', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `model_calculator_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

const claudeCodeLine = JSON.stringify({
  type: 'assistant',
  requestId: 'request-1',
  message: {
    id: 'message-1',
    model: 'cheap',
    usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 5000 },
  },
});

describe('model calculator WebMCP tools', () => {
  it('reads the comparison with the cheapest model first', async () => {
    const { call } = setUp();

    const result = (await call('get_cost_comparison')) as Comparison;

    expect(result.tokenCounts).toEqual(example);
    expect(result.models.map(({ id, cost }) => [id, cost])).toEqual([
      ['cheap', 3],
      ['costly', 60],
    ]);
    expect(result.session).toBeNull();
    expect(result.verdict.headline).toBe(
      'Cheap is the cheapest model, at $3.00 for these token counts.',
    );
  });

  it('sets the counts it is given, keeps the rest, and prices them', async () => {
    const { call, state } = setUp();

    const result = (await call('set_token_counts', {
      output: 0,
      cacheRead: 2_000_000,
    })) as Comparison;

    expect(state.usage).toEqual({ ...example, output: 0, cacheRead: 2_000_000 });
    expect(result.models[0]).toMatchObject({ id: 'cheap', cost: 1.2 });
  });

  it('refuses a count that is not a whole, non-negative number', async () => {
    const { call, state } = setUp();

    await expect(call('set_token_counts', { output: -5 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_token_counts', { output: '1M' })).resolves.toMatchObject({ ok: false });
    expect(state.usage).toEqual(example);
  });

  it('prices a locally loaded session, then clears it', async () => {
    const { call, state } = setUp();

    const file = new File([claudeCodeLine], 'session.jsonl');
    state.session = await readSessionFiles([{ file, path: file.name }]);
    state.usage = state.session.total;
    const priced = (await call('get_cost_comparison')) as Comparison;

    expect(priced.session).toMatchObject({ requests: 1 });
    expect(state.usage).toMatchObject({ uncachedInput: 1200, cacheRead: 5000, output: 300 });
    expect(priced.models.find((model) => model.id === 'cheap')?.usedInSession).toBe(true);

    const cleared = (await call('clear_session')) as Comparison;

    expect(cleared.session).toBeNull();
    expect(state.usage).toEqual(example);
  });

  it('refuses a transcript record in the API usage tool', async () => {
    const { call } = setUp();
    const text = JSON.stringify({
      sessionId: 'fixture',
      type: 'assistant',
      message: { usage: { input_tokens: 1200, output_tokens: 300 } },
    });

    await expect(call('price_pasted_text', { text })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('file picker'),
    });
  });

  it('prices usage pasted from an API response and drops a loaded session', async () => {
    const { call, state } = setUp();

    await call('load_sample_session');

    const result = (await call('price_pasted_text', {
      text: '{"usage":{"input_tokens":2000,"output_tokens":500}}',
    })) as Comparison;

    expect(state.session).toBeNull();
    expect(state.usage).toMatchObject({ uncachedInput: 2000, output: 500 });
    expect(result.session).toBeNull();
  });

  it('says so, and changes nothing, when pasted text holds no usage', async () => {
    const { call, state } = setUp();

    await expect(call('price_pasted_text', { text: 'hello' })).resolves.toMatchObject({
      ok: false,
    });
    expect(state.usage).toEqual(example);
  });

  it('loads the sample session and starts blank, with the page’s own answer for each', async () => {
    const { call, state } = setUp();

    const sample = (await call('load_sample_session')) as Comparison;

    expect(state.session?.requests).toBe(3);
    expect(sample.verdict.headline).toContain('for this session');

    const blank = (await call('start_blank')) as Comparison;

    expect(state.session).toBeNull();
    expect(blank.verdict.headline).toBe('Enter token counts to see which model is cheapest.');
  });
});
