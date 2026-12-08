import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { buildHookShapes } from './build-shapes';
import { checkPayload } from './check';
import type { CheckResult, PayloadKind } from './check';
import { createDraftStore } from './draft-store';
import { factsFor } from './facts';
import { detectEvent } from './pasted-payload';
import type { Tool } from './facts';
import { applyToolExample, toolExamplesFor } from './tool-examples';
import { createWebMcpTools } from './web-mcp-tools';
import type { HookExplorerPage } from './web-mcp-tools';

const shapes = buildHookShapes();

type Answer = {
  target: { id: Tool };
  event: { name: string; alsoIn: string | null };
  filter: string;
  listedEvents: string[];
  payloadKind: PayloadKind;
  payload: string;
  status: string;
  verdict: { headline: string; tone: string | null; steps: string[] };
  toolExamples: string[];
  detectedEvent: string | null;
  check:
    | null
    | { ok: true; message: string }
    | { ok: false; syntaxError: string | null; issues: { path: string }[] };
};

/** A page that behaves as +page.svelte does, over the same pure modules. */
const setUp = (): { call: (name: string, input?: object) => Promise<unknown> } => {
  const sampleFor = (tool: Tool, name: string, kind: PayloadKind): string => {
    const event = shapes[tool].events.find((candidate) => candidate.name === name);

    return (kind === 'input' ? event?.sampleInput : event?.sampleOutput) ?? '';
  };
  const drafts = createDraftStore(sampleFor);
  const state = {
    tool: 'claude' as Tool,
    event: 'PreToolUse',
    filter: '',
    kind: 'input' as PayloadKind,
    draft: sampleFor('claude', 'PreToolUse', 'input'),
    status: '',
    result: null as CheckResult | null,
  };
  const show = (): void => {
    state.draft = drafts.get(state.tool, state.event, state.kind);
    state.result = null;
  };

  const page: HookExplorerPage = {
    shapes,
    state: () => ({
      ...state,
      checkerFailed: false,
      toolExampleIds:
        state.kind === 'input' &&
        shapes[state.tool].events
          .find((event) => event.name === state.event)
          ?.input.some((field) => field.name === 'tool_input')
          ? toolExamplesFor[state.tool].map((example) => example.id)
          : [],
      detectedEvent:
        state.kind === 'input'
          ? detectEvent(
              state.draft,
              shapes[state.tool].events.map((event) => event.name),
              state.event,
            )
          : null,
      startMessage: null,
      listedEvents: Object.entries(factsFor[state.tool])
        .filter(([name, fact]) => {
          const query = state.filter.trim().toLowerCase();

          return (
            query === '' ||
            name.toLowerCase().includes(query) ||
            fact.fires.toLowerCase().includes(query)
          );
        })
        .map(([name]) => name),
    }),
    setFilter: (query) => {
      state.filter = query;
    },
    selectEvent: async (name) => {
      state.event = name;
      state.status = '';
      show();
    },
    changeTool: (next) => {
      const previous = state.event;
      state.tool = next;
      state.status = '';
      if (!shapes[next].events.some((event) => event.name === state.event)) {
        state.event = 'PreToolUse';
        state.status = `${next === 'codex' ? 'Codex' : 'Claude Code'} has no ${previous} event. Showing ${state.event}.`;
      }
      show();
    },
    changeKind: (next) => {
      state.kind = next;
      show();
    },
    setDraft: (text) => {
      state.draft = text;
      drafts.edit(state.tool, state.event, state.kind, text);
      state.result = null;
    },
    resetDraft: () => {
      state.draft = drafts.reset(state.tool, state.event, state.kind);
      state.result = null;
    },
    useToolExample: (id) => {
      const example = toolExamplesFor[state.tool].find((candidate) => candidate.id === id);
      const offered = shapes[state.tool].events
        .find((event) => event.name === state.event)
        ?.input.some((field) => field.name === 'tool_input');
      if (!example || !offered || state.kind !== 'input') return false;

      const next = applyToolExample(
        state.draft,
        sampleFor(state.tool, state.event, 'input'),
        example,
      );
      if (next === null) return false;
      page.setDraft(next);

      return true;
    },
    useDetectedEvent: async () => {
      const name = detectEvent(
        state.draft,
        shapes[state.tool].events.map((event) => event.name),
        state.event,
      );
      if (!name) return false;

      const text = state.draft;
      await page.selectEvent(name);
      page.setDraft(text);

      return true;
    },
    check: async () => {
      state.result = checkPayload(state.tool, state.event, state.kind, state.draft);
    },
    settled: () => Promise.resolve(),
  };

  const tools = toModelContextTools('hook-explorer', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `hook_explorer_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    },
  };
};

describe('hook explorer WebMCP tools', () => {
  it('reads the opening state', async () => {
    const { call } = setUp();

    const state = (await call('get_explorer_state')) as Answer & { exitCodes: object };

    expect(state.target.id).toBe('claude');
    expect(state.event.name).toBe('PreToolUse');
    expect(state.listedEvents).toHaveLength(33);
    expect(state.payload).toContain('"hook_event_name": "PreToolUse"');
    expect(state.check).toBeNull();
    expect(state.exitCodes).toHaveProperty('codex');
  });

  it('reads an event of the other tool without changing the page', async () => {
    const { call } = setUp();

    const detail = (await call('read_event', { tool: 'codex', event: 'PreToolUse' })) as {
      target: { id: string };
      sampleStdin: string;
      onlyInCodex: object;
    };
    const state = (await call('get_explorer_state')) as Answer;

    expect(detail.target.id).toBe('codex');
    expect(detail.sampleStdin).toContain('PreToolUse');
    expect(detail.onlyInCodex).toBeTruthy();
    expect(state.target.id).toBe('claude');
  });

  it('says which events exist when read_event or select_event is given an unknown one', async () => {
    const { call } = setUp();

    for (const name of ['read_event', 'select_event']) {
      const answer = (await call(name, { event: 'NoSuchEvent' })) as { ok: boolean; error: string };

      expect(answer.ok).toBe(false);
      expect(answer.error).toContain('PreToolUse');
    }
  });

  it('falls back to PreToolUse when the other tool lacks the event', async () => {
    const { call } = setUp();

    await call('select_event', { event: 'PreModelSwitch' });
    const answer = (await call('set_target', { tool: 'codex' })) as Answer;

    expect(answer.target.id).toBe('codex');
    expect(answer.event.name).toBe('PreToolUse');
    expect(answer.status).toBe('Codex has no PreModelSwitch event. Showing PreToolUse.');
    expect(answer.listedEvents).toHaveLength(12);
  });

  it('selects an event and shows its sample payload', async () => {
    const { call } = setUp();

    const answer = (await call('select_event', { event: 'Stop' })) as Answer;

    expect(answer.event.name).toBe('Stop');
    expect(answer.payload).toContain('"hook_event_name": "Stop"');
  });

  it('filters the list without changing the selection, and an empty query clears it', async () => {
    const { call } = setUp();

    const filtered = (await call('filter_events', { query: 'compact' })) as Answer;

    expect(filtered.listedEvents).toEqual(['PreCompact', 'PostCompact']);
    expect(filtered.event.name).toBe('PreToolUse');
    expect(
      ((await call('filter_events', { query: 'no-such-event' })) as Answer).listedEvents,
    ).toEqual([]);
    expect(((await call('filter_events', { query: '' })) as Answer).listedEvents).toHaveLength(33);
  });

  it('switches to stdout and checks a payload against the selected event', async () => {
    const { call } = setUp();

    const switched = (await call('set_payload_kind', { kind: 'output' })) as Answer;
    expect(switched.payload).toContain('"hookEventName": "PreToolUse"');

    const checked = (await call('check_payload', {
      payload: '{ "hookSpecificOutput": { "hookEventName": "Stop" } }',
    })) as Answer;

    expect(checked.check).toMatchObject({ ok: false });
    expect(JSON.stringify(checked.check)).toContain('hookSpecificOutput.hookEventName');
  });

  it('checks the sample as valid, and clears the result when the payload is edited', async () => {
    const { call } = setUp();

    const valid = (await call('check_payload')) as Answer;
    expect(valid.check).toEqual({
      ok: true,
      message: 'Valid stdin for PreToolUse in Claude Code.',
    });

    const edited = (await call('set_payload', { payload: '{ "session_id": ' })) as Answer;
    expect(edited.check).toBeNull();

    const broken = (await call('check_payload')) as Answer;
    expect(broken.check).toMatchObject({ ok: false });
    expect((broken.check as { syntaxError: string }).syntaxError).toBeTruthy();
  });

  it('keeps an edit when switching events and back, and reset restores the sample', async () => {
    const { call } = setUp();

    await call('set_payload', { payload: '{ "pasted": true }' });
    await call('select_event', { event: 'Stop' });
    const back = (await call('select_event', { event: 'PreToolUse' })) as Answer;
    expect(back.payload).toBe('{ "pasted": true }');

    const reset = (await call('reset_payload')) as Answer;
    expect(reset.payload).toContain('"hook_event_name": "PreToolUse"');
  });

  it('states the check in plain words with the next step, using the page’s words', async () => {
    const { call } = setUp();

    const before = (await call('get_explorer_state')) as Answer;
    expect(before.verdict.headline).toContain('Not checked yet');

    const valid = (await call('check_payload')) as Answer;
    expect(valid.verdict).toMatchObject({
      headline: 'Valid stdin for PreToolUse in Claude Code.',
      tone: 'good',
    });

    const broken = (await call('check_payload', {
      payload: '{ "session_id": 42, "cwd": "/tmp" }',
    })) as Answer;
    expect(broken.verdict.tone).toBe('problem');
    expect(broken.verdict.steps[0]).toContain('Start with');
  });

  it('fills in a tool call only where the event has one', async () => {
    const { call } = setUp();

    const filled = (await call('use_tool_example', { example: 'bash' })) as Answer;
    expect(filled.toolExamples).toContain('bash');
    expect(JSON.parse(filled.payload).tool_input.command).toBe('npm test');
    expect(((await call('check_payload')) as Answer).check).toMatchObject({ ok: true });

    await call('select_event', { event: 'Stop' });
    const refused = (await call('use_tool_example', { example: 'bash' })) as {
      ok: boolean;
      error: string;
    };
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('no tool call');
  });

  it('leaves text that is not a JSON object alone and says why', async () => {
    const { call } = setUp();
    await call('set_payload', { payload: '{ "broken": ' });

    const refused = (await call('use_tool_example', { example: 'bash' })) as {
      ok: boolean;
      error: string;
    };
    expect(refused.ok).toBe(false);
    expect(refused.error).toContain('isn’t a JSON object');
    expect(((await call('get_explorer_state')) as Answer).payload).toBe('{ "broken": ');
  });

  it('moves a pasted payload to the event it names', async () => {
    const { call } = setUp();
    const pasted = '{ "hook_event_name": "Stop", "session_id": "abc" }';

    const edited = (await call('set_payload', { payload: pasted })) as Answer;
    expect(edited.detectedEvent).toBe('Stop');

    const moved = (await call('switch_to_detected_event')) as Answer;
    expect(moved.event.name).toBe('Stop');
    expect(moved.payload).toBe(pasted);
    expect(moved.detectedEvent).toBeNull();

    const none = (await call('switch_to_detected_event')) as { ok: boolean };
    expect(none.ok).toBe(false);
  });

  it('refuses input that does not fit the schema', async () => {
    const { call } = setUp();

    await expect(call('set_target', { tool: 'gemini' })).resolves.toMatchObject({ ok: false });
    await expect(call('set_payload_kind', { kind: 'stdin' })).resolves.toMatchObject({ ok: false });
    await expect(call('set_payload', { payload: 5 })).resolves.toMatchObject({ ok: false });
  });
});
