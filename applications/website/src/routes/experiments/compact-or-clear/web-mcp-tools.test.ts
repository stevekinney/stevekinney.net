import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { assessCache } from './calibrate';
import type { Calibration } from './calibrate';
import { calibrationPatch, discardPatch, mergeBackup } from './import-state';
import type { ImportedFields } from './import-state';
import type { ModelPrice, SessionPricing } from './pricing';
import { createScenario } from './scenario';
import type { Scenario, ScenarioField } from './scenario';
import { createWebMcpTools } from './web-mcp-tools';
import type { CompactOrClearPage } from './web-mcp-tools';

const price = (id: string, name: string, input: number, output: number): ModelPrice => ({
  id,
  name,
  input,
  cachedInput: input / 10,
  cacheWrite5m: input * 1.25,
  cacheWrite1h: input * 2,
  output,
  identifiers: [id],
});

const pricing: SessionPricing = {
  updated: '2026-11-28',
  models: [
    price('claude-opus-5-5', 'Claude Opus 5.5', 4, 20),
    price('claude-sonnet-5-5', 'Claude Sonnet 5.5', 2, 10),
    price('claude-haiku-4-5', 'Claude Haiku 4.5', 1, 5),
  ],
  defaultModelId: 'claude-opus-5-5',
  defaultSwitchId: 'claude-sonnet-5-5',
};

type State = {
  scenario: Scenario;
  calibration: Calibration | null;
  imported: ImportedFields;
  backup: Partial<Scenario> | null;
};

/** The page's own state handling, with the same pure functions, minus Svelte. */
const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: State;
} => {
  const state: State = {
    scenario: createScenario(pricing),
    calibration: null,
    imported: {},
    backup: null,
  };
  const page: CompactOrClearPage = {
    pricing,
    scenario: () => ({ ...state.scenario }),
    calibration: () => state.calibration,
    imported: () => ({ ...state.imported }),
    assessment: () =>
      state.calibration
        ? assessCache(state.calibration.lastTimestamp, Date.now(), state.scenario.ttl)
        : null,
    change: (patch) => {
      Object.assign(state.scenario, patch);
      for (const field of Object.keys(patch) as ScenarioField[]) delete state.imported[field];
    },
    applyReadout: (readout) => {
      const patch: Partial<Scenario> = { contextNow: readout.contextNow };
      if (readout.baseline !== null) patch.baseline = readout.baseline;
      page.change(patch);
    },
    applyCalibration: (calibration) => {
      Object.assign(state.scenario, discardPatch(state.backup, state.imported));
      state.imported = {};

      const next = assessCache(
        calibration.lastTimestamp,
        Date.now(),
        calibration.ttl ?? state.scenario.ttl,
      );
      const { patch, imported } = calibrationPatch(calibration, next);

      state.backup = mergeBackup(state.scenario, state.backup, state.imported, imported);
      Object.assign(state.scenario, patch);
      Object.assign(state.imported, imported);
      state.calibration = calibration;
    },
    discardImport: () => {
      Object.assign(state.scenario, discardPatch(state.backup, state.imported));
      state.imported = {};
      state.backup = null;
      state.calibration = null;
    },
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('compact-or-clear', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `compact_or_clear_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

type Answer = {
  verdict: {
    headline: string;
    tone: string | null;
    toneLabel: string | null;
    detail: string | null;
    steps: string[];
  };
  cheapest: string;
  paybacks: string;
  scenario: Record<string, unknown>;
  costAfterTurns: { keep: number; compact: number; switch: number | null };
  paybackTurns: { compact: number | null; switch: number | null };
  calibration: Record<string, unknown> | null;
};

const assistant = (id: string, timestamp: string, read: number, write: number, output: number) =>
  JSON.stringify({
    type: 'assistant',
    sessionId: 'session-1',
    timestamp,
    message: {
      id,
      model: 'claude-haiku-4-5',
      role: 'assistant',
      usage: {
        input_tokens: 0,
        cache_read_input_tokens: read,
        cache_creation_input_tokens: write,
        output_tokens: output,
      },
    },
  });

const transcript = (): string =>
  [
    assistant('a', new Date(Date.now() - 120_000).toISOString(), 0, 40_000, 100),
    assistant('b', new Date(Date.now() - 60_000).toISOString(), 40_000, 5_000, 300),
  ].join('\n');

describe('compact or clear WebMCP tools', () => {
  it('reads the default answer the page shows', async () => {
    const { call } = setUp();

    const answer = (await call('get_answer')) as Answer;

    expect(answer.verdict).toMatchObject({
      headline: 'Compact now.',
      tone: 'caution',
      toneLabel: 'Worth a look',
    });
    expect(answer.verdict.detail).toMatch(/^Over the next 30 turns, /);
    expect(answer.verdict.steps[0]).toContain('/compact');
    expect(answer.paybacks).toContain('Compacting costs');
    expect(answer.paybacks).toContain('Switching to Claude Sonnet 5.5 costs');
    expect(answer.scenario).toMatchObject({ contextNow: 400_000, turns: 30, cacheWarm: true });
    expect(answer.calibration).toBeNull();
  });

  it('changes only the fields it is given and returns the new answer', async () => {
    const { call, state } = setUp();

    const answer = (await call('set_scenario', {
      turns: 60,
      cacheWarm: false,
      cacheLifetime: '5m',
      contextNow: 800_000,
    })) as Answer;

    expect(state.scenario).toMatchObject({
      turns: 60,
      warm: false,
      ttl: '5m',
      contextNow: 800_000,
      inputPerTurn: 5_000,
    });
    expect(answer.verdict.detail).toContain('Over the next 60 turns');
    expect(answer.scenario).toMatchObject({ cacheWarm: false, cacheLifetime: '5m' });
  });

  it('refuses a call that changes nothing, and values outside the boxes limits', async () => {
    const { call, state } = setUp();

    await expect(call('set_scenario', {})).resolves.toMatchObject({ ok: false });
    await expect(call('set_scenario', { turns: 501 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_scenario', { summaryPercent: 0 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_scenario', { modelId: 'gpt' })).resolves.toMatchObject({ ok: false });
    expect(state.scenario).toEqual(createScenario(pricing));
  });

  it('never switches to the model it is already on', async () => {
    const { call, state } = setUp();

    await expect(call('set_scenario', { switchModelId: 'claude-opus-5-5' })).resolves.toMatchObject(
      { ok: false, error: expect.stringContaining('different model') },
    );
    expect(state.scenario.switchId).toBe('claude-sonnet-5-5');

    // Moving to the switch target leaves the page to pick the cheapest other model.
    const answer = (await call('set_scenario', { modelId: 'claude-sonnet-5-5' })) as Answer;

    expect(answer.scenario).toMatchObject({ switchModelId: 'claude-haiku-4-5' });
    expect(answer.verdict.detail).toContain('Claude Haiku 4.5');
  });

  it('reads one turn of the chart, and refuses a turn past the end', async () => {
    const { call } = setUp();
    const answer = (await call('get_answer')) as Answer;

    const last = (await call('read_turn', { turn: 30 })) as { keep: number; compact: number };
    const start = (await call('read_turn', { turn: 0 })) as { keep: number };

    expect(last.keep).toBeCloseTo(answer.costAfterTurns.keep, 6);
    expect(last.compact).toBeCloseTo(answer.costAfterTurns.compact, 6);
    expect(start.keep).toBe(0);
    await expect(call('read_turn', { turn: 31 })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('0 to 30'),
    });
  });

  it('lists the models and the rule-of-thumb table', async () => {
    const { call } = setUp();

    const models = (await call('list_models')) as { models: { id: string }[] };
    const table = (await call('get_rule_of_thumb')) as {
      rows: { context: string; compactWarm: string }[];
    };

    expect(models.models.map((model) => model.id)).toEqual(pricing.models.map(({ id }) => id));
    expect(table.rows.map((row) => row.context)).toEqual(['50K', '100K', '200K', '400K', '800K']);
  });

  it('calibrates from a transcript given as text and says which fields came from it', async () => {
    const { call, state } = setUp();

    const answer = (await call('load_session', {
      files: [{ name: 'session.jsonl', text: transcript() }],
    })) as Answer & { status: string };

    expect(answer.status).toBe('Read 1 file.');
    expect(answer.scenario).toMatchObject({ contextNow: 45_000, modelId: 'claude-haiku-4-5' });
    expect(answer.calibration).toMatchObject({
      turns: 2,
      pricedAs: 'Claude Haiku 4.5',
      cacheAssessment: expect.stringContaining('within the 1-hour TTL'),
    });
    expect(Object.keys(state.imported)).toContain('contextNow');
    expect(JSON.stringify(answer)).not.toContain('"type":"assistant"');
  });

  it('says why a transcript can not calibrate anything, and changes nothing', async () => {
    const { call, state } = setUp();

    await expect(
      call('load_session', { files: [{ name: 'notes.txt', text: 'hello' }] }),
    ).resolves.toMatchObject({ ok: false, error: expect.stringContaining('.jsonl') });
    await expect(
      call('load_session', { files: [{ name: 'a.jsonl', text: 'not json\n' }] }),
    ).resolves.toMatchObject({ ok: false, error: expect.stringContaining('Claude Code session') });
    expect(state.calibration).toBeNull();
  });

  it('reads a pasted /context readout into context now and the baseline', async () => {
    const { call, state } = setUp();

    const answer = (await call('load_context_readout', {
      text: 'Tokens: 120k / 1m (12%)\nSystem prompt: 20k tokens\nSystem tools: 10k tokens\nMessages: 90k tokens',
    })) as Answer & { status: string };

    expect(state.scenario).toMatchObject({ contextNow: 120_000, baseline: 30_000 });
    expect(answer.status).toContain('Read 120K tokens');
    expect(answer.scenario).toMatchObject({ contextNow: 120_000, baseline: 30_000 });
  });

  it('says what to paste when the readout can not be read, and changes nothing', async () => {
    const { call, state } = setUp();

    await expect(call('load_context_readout', { text: 'hello' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('/context'),
    });
    expect(state.scenario).toEqual(createScenario(pricing));
  });

  it('uses the first turn as the baseline, then discards the import', async () => {
    const { call, state } = setUp();
    const files = [{ name: 'session.jsonl', text: transcript() }];

    await expect(call('use_baseline_estimate')).resolves.toMatchObject({ ok: false });
    await expect(call('discard_import')).resolves.toMatchObject({ ok: false });

    await call('load_session', { files });
    await call('set_scenario', { turns: 10 });
    await call('use_baseline_estimate');
    expect(state.scenario.baseline).toBe(40_000);

    const answer = (await call('discard_import')) as Answer;

    expect(answer.calibration).toBeNull();
    // Context and model go back, while the turns the visitor set stay.
    expect(state.scenario).toMatchObject({
      contextNow: 400_000,
      modelId: 'claude-opus-5-5',
      turns: 10,
      baseline: 40_000,
    });
  });
});
