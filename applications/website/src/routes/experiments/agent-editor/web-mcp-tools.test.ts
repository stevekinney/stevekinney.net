import { describe, expect, it } from 'vitest';

import { readToolAccess } from '$lib/experiments/tool-rules/tool-rules';
import type { ToolAccess } from '$lib/experiments/tool-rules/tool-rules';
import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { sampleDocument, blankDocument, switchTarget, writeToolList, writeValue } from './document';
import type { AgentDocument, Target } from './document';
import type { FieldDefinition } from './fields';
import { buildReport, parseStructured, readAgentFile } from './workbench';
import type { AgentSource } from './workbench';
import { createWebMcpTools } from './web-mcp-tools';
import type { AgentEditorPage } from './web-mcp-tools';

type Answer = {
  ok: true;
  target: Target;
  verdict: {
    headline: string;
    tone: string | null;
    toneLabel: string | null;
    detail: string | null;
    steps: string[];
    errors: number;
    issues: { severity: string; message: string }[];
  };
  history: { canUndo: boolean; canRedo: boolean };
  fieldIssues: Record<string, { message: string }[]>;
  file: { name: string; text: string };
  load: { message: string | null; error: string | null; chooseOneOf: string[] };
  claudeToolAccess: ToolAccess;
  document?: { name: string; body: string; codex: Record<string, unknown> };
};

const options = {
  permissionMode: ['default', 'plan'],
  memory: ['user', 'project'],
  isolation: ['worktree'],
  color: ['red', 'blue'],
  cacheTtl: ['5m', '1h'],
  modelReasoningSummary: ['auto', 'concise', 'detailed', 'none'],
  modelVerbosity: ['low', 'high'],
  sandboxMode: ['read-only', 'workspace-write'],
};

const setUp = (
  ready = true,
): {
  call: (name: string, input?: object) => Promise<unknown>;
  state: { agent: AgentDocument; target: Target };
} => {
  const state = {
    agent: sampleDocument(),
    target: 'claude' as Target,
    source: null as AgentSource | null,
    draftErrors: {} as Record<string, string>,
    message: null as string | null,
    error: null as string | null,
    choices: [] as { path: string; text: string }[],
    emptyAllowlist: false,
    past: [] as AgentDocument[],
    future: [] as AgentDocument[],
  };
  const remember = (): void => {
    state.past.push(state.agent);
    state.future = [];
  };
  const reset = (next: AgentDocument): void => {
    remember();
    state.agent = next;
    state.draftErrors = {};
    state.choices = [];
  };
  const load = (path: string, text: string): void => {
    const loaded = readAgentFile(path, text);
    if (!loaded.ok) {
      state.error = `${path}: ${loaded.message} Nothing was changed.`;
      return;
    }
    state.agent = loaded.document;
    state.source = loaded.source;
    state.target = loaded.target;
    state.choices = [];
    state.message = `Loaded ${path}.`;
  };
  const page: AgentEditorPage = {
    options,
    codexModels: ['gpt-6'],
    document: () => state.agent,
    target: () => state.target,
    toolAccess: () =>
      readToolAccess(state.agent.claude['tools'], state.agent.claude['disallowedTools']),
    draftErrors: () => state.draftErrors,
    report: () => buildReport(state.agent, state.target, state.source),
    loadStatus: () => ({
      message: state.message,
      error: state.error,
      choices: state.choices.map((choice) => choice.path),
      loading: false,
    }),
    ready: async () => ready,
    history: () => ({ canUndo: state.past.length > 0, canRedo: state.future.length > 0 }),
    undo: () => {
      const previous = state.past.pop();
      if (!previous) return false;
      state.future.unshift(state.agent);
      state.agent = previous;
      return true;
    },
    redo: () => {
      const next = state.future.shift();
      if (!next) return false;
      state.past.push(state.agent);
      state.agent = next;
      return true;
    },
    edit: (next) => {
      remember();
      state.agent = next;
    },
    changeTarget: (next) => {
      state.agent = switchTarget(state.agent, next);
      state.target = next;
    },
    setToolAccess: (access) => {
      const tools =
        access.mode === 'only'
          ? writeToolList(state.agent.claude['tools'], access.allowed)
          : undefined;
      const withTools = writeValue(state.agent, 'claude', 'tools', tools);
      state.agent = writeValue(
        withTools,
        'claude',
        'disallowedTools',
        writeToolList(state.agent.claude['disallowedTools'], access.blocked),
      );
    },
    setStructured: (field: FieldDefinition, text: string) => {
      const parsed = parseStructured(field, text);
      if (parsed.ok) state.agent = writeValue(state.agent, field.target, field.key, parsed.value);
    },
    startBlank: () => {
      reset(blankDocument());
      state.message = 'Started a blank agent.';
    },
    useSample: () => {
      reset(sampleDocument());
      state.message = 'Loaded the sample code reviewer.';
    },
    loadFiles: async (files) => {
      state.error = null;
      if (files.length === 1 && files[0]) load(files[0].path, files[0].text);
      else {
        state.choices = files;
        state.message = `Found ${files.length} agent files. Pick one below.`;
      }
    },
    choose: async (path) => {
      const choice = state.choices.find((candidate) => candidate.path === path);
      if (choice) load(choice.path, choice.text);
    },
    settled: async () => {},
  };
  const tools = toModelContextTools('agent-editor', createWebMcpTools(page));

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `agent_editor_${name}`);
      if (!tool) throw new Error(`No tool ${name}`);

      return Promise.resolve(tool.execute(input, {} as never));
    },
  };
};

const claudeFile = `---
name: test-writer
description: Writes tests for changed code. Use after a change, not for fixing bugs.
tools: Read, Grep
model: haiku
---

Write the tests.
`;

describe('agent editor WebMCP tools', () => {
  it('reads the document, verdict, and export in one call', async () => {
    const { call } = setUp();
    const result = (await call('get_agent')) as Answer;

    expect(result.verdict.headline).toBe('Ready for Claude Code');
    expect(result.file.name).toBe('code-reviewer.md');
    expect(result.file.text).toContain('name: code-reviewer');
    expect(result.document?.name).toBe('code-reviewer');
    expect(result.claudeToolAccess.allowed).toEqual(['Read', 'Grep', 'Glob']);
  });

  it('answers the same everywhere when the checks failed to load', async () => {
    const { call } = setUp(false);

    expect(await call('get_agent')).toMatchObject({ ok: false });
    expect(await call('set_basics', { name: 'x' })).toMatchObject({ ok: false });
  });

  it('sets the basics and reports the error a bad name causes', async () => {
    const { call, state } = setUp();
    const result = (await call('set_basics', { name: 'reviewer:plugin' })) as Answer;

    expect(state.agent.name).toBe('reviewer:plugin');
    expect(result.verdict.headline).toBe('1 error to fix');
    expect(result.fieldIssues['name']?.[0]?.message).toContain('colons');
  });

  it('makes the file name follow the name again when it is emptied', async () => {
    const { call, state } = setUp();

    await call('set_basics', { fileName: 'custom' });
    expect(((await call('get_export')) as { fileName: string }).fileName).toBe('custom.md');
    await call('set_basics', { fileName: '' });
    expect(state.agent.fileName).toBeNull();
  });

  it('asks for at least one basic', async () => {
    const { call } = setUp();

    expect(await call('set_basics', {})).toMatchObject({ ok: false });
  });

  it('sets selects, numbers, and booleans, and removes with null', async () => {
    const { call, state } = setUp();

    await call('set_field', { key: 'permissionMode', value: 'plan' });
    await call('set_field', { key: 'maxTurns', value: '25' });
    await call('set_field', { key: 'background', value: true });
    expect(state.agent.claude).toMatchObject({
      permissionMode: 'plan',
      maxTurns: 25,
      background: true,
    });

    const result = (await call('set_field', { key: 'permissionMode', value: null })) as Answer;
    expect(state.agent.claude['permissionMode']).toBeUndefined();
    expect(result.file.text).not.toContain('permissionMode');
  });

  it('rejects a choice outside the select and a key the tool lacks', async () => {
    const { call, state } = setUp();

    const choice = (await call('set_field', { key: 'permissionMode', value: 'yolo' })) as {
      error: string;
    };
    expect(choice.error).toContain('default, plan');
    expect(await call('set_field', { key: 'sandbox_mode', value: 'read-only' })).toMatchObject({
      ok: false,
    });
    expect(state.agent.claude['permissionMode']).toBeUndefined();
  });

  it('sets Codex settings by naming the target, and refuses skills', async () => {
    const { call, state } = setUp();

    await call('set_field', { target: 'codex', key: 'sandbox_mode', value: 'read-only' });
    expect(state.agent.codex['sandbox_mode']).toBe('read-only');
    expect(await call('set_field', { target: 'codex', key: 'skills', value: 'x' })).toMatchObject({
      ok: false,
    });
  });

  it('parses a YAML block before it changes anything', async () => {
    const { call, state } = setUp();

    const bad = (await call('set_field', { key: 'hooks', value: 'a: [unclosed' })) as {
      ok: boolean;
      error: string;
    };
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('Nothing was changed');
    expect(state.agent.claude['hooks']).toBeUndefined();

    await call('set_field', { key: 'hooks', value: 'Stop: []' });
    expect(state.agent.claude['hooks']).toEqual({ Stop: [] });
  });

  it('applies tool access presets and explicit lists', async () => {
    const { call } = setUp();

    const preset = (await call('set_tool_access', { preset: 'read-and-edit' })) as Answer;
    expect(preset.file.text).toContain('- Edit');

    const blocked = (await call('set_tool_access', { preset: 'everything' })) as Answer;
    expect(blocked.file.text).not.toContain('tools:');

    const some = (await call('set_tool_access', { blocked: ['Bash'] })) as Answer;
    expect(some.file.text).toContain('disallowedTools:');
  });

  it('rejects mixing a preset with lists and an allowlist while inheriting', async () => {
    const { call } = setUp();

    expect(await call('set_tool_access', { preset: 'read-only', allowed: ['Read'] })).toMatchObject(
      { ok: false },
    );
    expect(await call('set_tool_access', {})).toMatchObject({ ok: false });
    expect(await call('set_tool_access', { mode: 'inherit', allowed: ['Read'] })).toMatchObject({
      ok: false,
    });
  });

  it('writes Codex skill rules and the two switches', async () => {
    const { call, state } = setUp();

    await call('set_target', { target: 'codex' });
    const result = (await call('set_codex_skills', {
      rules: [{ match: 'name', target: 'deploy' }],
      bundledOff: true,
    })) as Answer;

    expect(result.file.text).toContain('[[skills.config]]\nname = "deploy"\nenabled = false');
    expect(state.agent.codex['skills']).toMatchObject({ bundled: { enabled: false } });

    await call('set_codex_skills', { rules: [], bundledOff: false });
    expect(state.agent.codex['skills']).toBeUndefined();
    expect(await call('set_codex_skills', {})).toMatchObject({ ok: false });
  });

  it('switches the tool and keeps every setting', async () => {
    const { call } = setUp();
    await call('set_field', { key: 'permissionMode', value: 'plan' });

    const codex = (await call('set_target', { target: 'codex' })) as Answer;
    expect(codex.target).toBe('codex');
    expect(codex.file.name).toBe('code-reviewer.toml');

    const claude = (await call('set_target', { target: 'claude' })) as Answer;
    expect(claude.file.text).toContain('permissionMode: plan');
  });

  it('loads one file, then asks which of several', async () => {
    const { call, state } = setUp();

    const one = (await call('load_agent_files', {
      files: [{ path: 'test-writer.md', text: claudeFile }],
    })) as Answer;
    expect(state.agent.name).toBe('test-writer');
    expect(one.file.text).toBe(claudeFile);

    const many = (await call('load_agent_files', {
      files: [
        { path: 'a.md', text: claudeFile },
        { path: 'b.toml', text: 'name = "b"\ndescription = "d"\ndeveloper_instructions = "x"' },
      ],
    })) as Answer;
    expect(many.load.chooseOneOf).toEqual(['a.md', 'b.toml']);

    const picked = (await call('choose_agent_file', { path: 'b.toml' })) as Answer;
    expect(picked.target).toBe('codex');
    expect(await call('choose_agent_file', { path: 'zzz.md' })).toMatchObject({ ok: false });
  });

  it('leaves the document alone when a file does not parse', async () => {
    const { call, state } = setUp();
    const result = (await call('load_agent_files', {
      files: [{ path: 'broken.toml', text: 'name = "unterminated' }],
    })) as Answer;

    expect(result.load.error).toContain('TOML');
    expect(state.agent.name).toBe('code-reviewer');
  });

  it('starts blank and resets to the sample', async () => {
    const { call } = setUp();

    const blank = (await call('start_blank')) as Answer;
    expect(blank.verdict.errors).toBe(0);

    const sample = (await call('use_sample')) as Answer;
    expect(sample.verdict.headline).toBe('Ready for Claude Code');
  });

  it('speaks the page’s verdict words, errors first, with the next step', async () => {
    const { call } = setUp();

    const clean = (await call('get_agent')) as Answer;
    expect(clean.verdict).toMatchObject({
      headline: 'Ready for Claude Code',
      tone: 'good',
      toneLabel: 'Looks good',
    });
    expect(clean.verdict.steps[0]).toContain('.claude/agents/code-reviewer.md');

    const broken = (await call('set_basics', { name: 'reviewer:plugin' })) as Answer;
    expect(broken.verdict.tone).toBe('problem');
    expect(broken.verdict.steps[0]).toContain('Fix the error');
    expect(broken.verdict.issues[0]?.severity).toBe('error');
  });

  it('warns that a Codex file drops the limits the Claude Code file sets', async () => {
    const { call } = setUp();

    const codex = (await call('set_target', { target: 'codex' })) as Answer;

    expect(codex.verdict.headline).toBe('Ready for Codex');
    expect(codex.verdict.tone).toBe('caution');
    expect(codex.verdict.steps.join(' ')).toContain('tools');
  });

  it('undoes and redoes a change, and says when there is nothing to do', async () => {
    const { call, state } = setUp();

    expect(await call('undo')).toMatchObject({ ok: false });
    expect(await call('redo')).toMatchObject({ ok: false });

    const changed = (await call('set_basics', { name: 'other-name' })) as Answer;
    expect(changed.history).toEqual({ canUndo: true, canRedo: false });

    const undone = (await call('undo')) as Answer;
    expect(state.agent.name).toBe('code-reviewer');
    expect(undone.history).toEqual({ canUndo: false, canRedo: true });

    await call('redo');
    expect(state.agent.name).toBe('other-name');
  });

  it('brings the document back after starting blank', async () => {
    const { call, state } = setUp();

    await call('start_blank');
    expect(state.agent.name).toBe('');
    await call('undo');
    expect(state.agent.name).toBe('code-reviewer');
  });

  it('exports the text a download or copy would carry', async () => {
    const { call } = setUp();
    const claude = (await call('get_export')) as { mediaType: string; text: string };
    expect(claude.mediaType).toBe('text/markdown');

    await call('set_target', { target: 'codex' });
    const codex = (await call('get_export')) as { mediaType: string; fileName: string };
    expect(codex).toMatchObject({ mediaType: 'application/toml', fileName: 'code-reviewer.toml' });
  });

  it('lists the fields of a tool with their current values', async () => {
    const { call } = setUp();
    const result = (await call('list_fields', { target: 'codex' })) as {
      fields: { key: string; choices?: string[] }[];
    };

    expect(result.fields.map((field) => field.key)).toContain('sandbox_mode');
    expect(result.fields.find((field) => field.key === 'sandbox_mode')?.choices).toEqual(
      options.sandboxMode,
    );
  });

  it('tells an agent how to fix input that does not fit', async () => {
    const { call } = setUp();
    const result = (await call('set_field', { key: 'nope', value: 'x' })) as {
      ok: boolean;
      error: string;
    };

    expect(result.ok).toBe(false);
    expect(result.error).toContain('key');
  });
});
