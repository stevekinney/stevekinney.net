import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { applyPreset, findPreset } from './presets';
import type { PresetId } from './presets';
import type { Handoff } from './pipelining';
import { defaultScenario } from './scenario';
import type { Scenario } from './scenario';
import { createWebMcpTools } from './web-mcp-tools';
import type { DelegationEconomicsPage } from './web-mcp-tools';

const models = [
  { id: 'sonnet', name: 'Sonnet', input: 2, output: 10 },
  { id: 'haiku', name: 'Haiku', input: 1, output: 5 },
];

type Result = {
  inputs: Scenario;
  preset: PresetId | null;
  model: { id: string };
  verdict: { headline: string; tone: string | null; toneLabel: string | null; steps: string[] };
  answer: {
    headline: string;
    detail: string;
    workers: number;
    speedup: number | null;
    fastestWorkers: number;
    fanCostUsd: number;
  };
  handoff: { style: Handoff; minutes: number };
  curve?: { workers: number }[];
};

const setUp = (): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { scenario: Scenario; preset: PresetId | null; handoff: Handoff };
} => {
  const state = {
    scenario: defaultScenario('sonnet'),
    preset: null as PresetId | null,
    handoff: 'barrier' as Handoff,
  };
  const page: DelegationEconomicsPage = {
    models,
    pricesUpdated: '2026-11-28',
    scenario: () => state.scenario,
    presetId: () => state.preset,
    handoff: () => state.handoff,
    change: (patch) => {
      state.scenario = { ...state.scenario, ...patch };
      state.preset = null;
    },
    loadSample: () => {
      state.scenario = defaultScenario(state.scenario.modelId);
      state.preset = null;
    },
    selectPreset: (id) => {
      const chosen = findPreset(id)!;
      state.scenario = applyPreset(chosen, state.scenario);
      state.preset = id;
    },
    setHandoff: (next) => {
      state.handoff = next;
    },
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('delegation-economics', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `delegation_economics_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

describe('delegation economics WebMCP tools', () => {
  it('reads the defaults, the answer the page shows, and the whole curve', async () => {
    const { call } = setUp();

    const result = (await call('get_scenario')) as Result;

    expect(result.answer.headline).toBe('4 workers: 1.33× faster, 1.53× the cost');
    expect(result.answer.detail).toContain('45 min instead of 60');
    expect(result.answer.fastestWorkers).toBe(3);
    expect(result.curve).toHaveLength(32);
    expect(result.handoff).toMatchObject({ style: 'barrier', minutes: 20 });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('returns the verdict the page shows, in the page’s own words', async () => {
    const { call } = setUp();

    const result = (await call('get_scenario')) as Result;

    expect(result.verdict).toMatchObject({
      headline: 'Faster, but not worth the cost: 1.33× faster for 1.53× the cost.',
      tone: null,
      toneLabel: null,
    });
    expect(result.verdict.steps.length).toBeGreaterThan(0);

    const files = (await call('choose_preset', { preset: 'ten-files' })) as Result;

    expect(files.verdict.headline).toMatch(/^Worth fanning out/);
  });

  it('loads the sample, keeping the model and clearing the preset', async () => {
    const { call, state } = setUp();

    await call('set_inputs', { modelId: 'haiku', workers: 9 });
    const result = (await call('load_sample')) as Result;

    expect(state.scenario).toEqual(defaultScenario('haiku'));
    expect(result.preset).toBeNull();
    expect(result.answer.workers).toBe(4);
  });

  it('sets only the inputs it is given and returns the new answer', async () => {
    const { call, state } = setUp();

    const result = (await call('set_inputs', { workers: 1 })) as Result;

    expect(state.scenario).toEqual({ ...defaultScenario('sonnet'), workers: 1 });
    expect(result.answer.headline).toBe('1 worker is just the solo session.');
  });

  it('switches the worker model and reprices', async () => {
    const { call } = setUp();
    const before = (await call('get_scenario')) as Result;

    const after = (await call('set_inputs', { modelId: 'haiku' })) as Result;

    expect(after.model.id).toBe('haiku');
    expect(after.answer.fanCostUsd).toBeCloseTo(before.answer.fanCostUsd / 2, 3);
  });

  it('refuses values outside the page limits and asks for something to change', async () => {
    const { call, state } = setUp();

    await expect(call('set_inputs', { workers: 33 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_inputs', { workers: 2.5 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_inputs', { serialFraction: 40 })).resolves.toMatchObject({ ok: false });
    await expect(call('set_inputs', { modelId: 'gpt' })).resolves.toMatchObject({ ok: false });
    await expect(call('set_inputs', {})).resolves.toMatchObject({ ok: false });
    expect(state.scenario).toEqual(defaultScenario('sonnet'));
  });

  it('clears the chosen preset when an input changes', async () => {
    const { call } = setUp();

    expect(((await call('choose_preset', { preset: 'ten-files' })) as Result).preset).toBe(
      'ten-files',
    );
    expect(((await call('set_inputs', { workers: 6 })) as Result).preset).toBeNull();
  });

  it('types text through the same parsers as the boxes', async () => {
    const { call, state } = setUp();

    await call('enter_field_text', { field: 'sharedTokens', text: '500k' });
    expect(state.scenario.sharedTokens).toBe(500_000);

    await call('enter_field_text', { field: 'serialFraction', text: '25%' });
    expect(state.scenario.serialFraction).toBe(0.25);

    // Held to the box's limit, as a visitor typing 99 workers would be.
    const held = (await call('enter_field_text', { field: 'workers', text: '99' })) as Result;
    expect(held.inputs.workers).toBe(32);
  });

  it('rejects text the box would reject, and changes nothing', async () => {
    const { call, state } = setUp();

    const answer = await call('enter_field_text', { field: 'workers', text: 'abc' });

    expect(answer).toMatchObject({ ok: false });
    expect((answer as { error: string }).error).toContain('workers');
    expect(state.scenario).toEqual(defaultScenario('sonnet'));
  });

  it('loads a preset the way its button does', async () => {
    const { call } = setUp();

    const result = (await call('choose_preset', { preset: 'four-reviewers' })) as Result;

    expect(result.answer.headline).toBe('4 workers: 1.52× faster, 3.02× the cost');
    await expect(call('choose_preset', { preset: 'nope' })).resolves.toMatchObject({ ok: false });
  });

  it('switches the handoff and reports the shorter finish', async () => {
    const { call, state } = setUp();

    const result = (await call('set_handoff', { style: 'pipeline' })) as Result;

    expect(state.handoff).toBe('pipeline');
    expect(result.handoff).toMatchObject({ style: 'pipeline', minutes: 11 });
  });
});
