import { describe, expect, it } from 'vitest';

import type { SourceFile } from '$lib/experiments/dropped-files';
import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { analyzeWorkflow } from './analyze-workflow';
import { defaultCodexExportOptions } from './codex-export-options';
import type { CodexExportOptions } from './codex-export-options';
import sample from './sample.workflow.js?raw';
import { blankWorkflow, stripCodeFence } from './workflow-input';
import { checkWorkflow } from './workflow-checks';
import type { ParseError, WorkflowCheck, WorkflowDiagram } from './workflow-model';
import { createWebMcpTools } from './web-mcp-tools';
import type { WorkflowVisualizerPage } from './web-mcp-tools';

const small = `export const meta = { name: 'count-todos', description: 'Count the TODO comments' };

const count = await agent('Count the TODO comments in src/.', { label: 'Count TODOs', model: 'haiku' });
return count;
`;

const other = `export const meta = { name: 'other-flow', description: 'Another made-up workflow' };

await agent('Do the other thing.', { label: 'Other', model: 'opus' });
`;

const initial = analyzeWorkflow(sample);
if (!initial.ok) throw new Error('The sample should parse.');

type Answer = {
  ok?: boolean;
  error?: string;
  upToDate: boolean;
  parseError: ParseError | null;
  diagramIsStale: boolean;
  workflow: { name: string } | null;
  summary: { agentCalls: number; fanOuts: number };
  verdict: {
    headline: string;
    tone: string | null;
    toneLabel: string | null;
    detail: string | null;
    steps: string[];
    errors: number;
    warnings: number;
  };
  checks: WorkflowCheck[];
  agents: { line: number; title: string; model: string | null }[];
  selectedLine: number | null;
  load: { message: string | null; error: string | null; choices: string[]; canUndo: boolean };
  export: {
    options: CodexExportOptions;
    claudeModels: { name: string; calls: number }[];
    file: { ok: boolean; fileName?: string; error?: string; notes?: { feature: string }[] };
  };
};

/** A page that behaves like the real one: the diagram only changes when the script parses. */
const setUp = (): {
  call: <Result = Answer>(name: string, input?: object) => Promise<Result>;
  state: {
    script: string;
    analyzed: string;
    options: CodexExportOptions;
    replaced: string | null;
    choices: SourceFile[];
    revealed: number[];
  };
} => {
  const state = {
    script: sample,
    analyzed: sample,
    diagram: initial as WorkflowDiagram,
    parseError: null as ParseError | null,
    checks: [] as readonly WorkflowCheck[],
    options: { ...defaultCodexExportOptions },
    replaced: null as string | null,
    choices: [] as SourceFile[],
    selected: null as number | null,
    message: null as string | null,
    error: null as string | null,
    revealed: [] as number[],
  };

  const replace = (text: string, message: string): void => {
    if (text !== state.script) state.replaced = state.script;
    state.script = text;
    state.choices = [];
    state.error = null;
    state.message = message;
  };

  const page: WorkflowVisualizerPage = {
    sampleSource: sample,
    openAiModels: ['gpt-test'],
    script: () => state.script,
    diagram: () => state.diagram,
    parseError: () => state.parseError,
    checks: () => state.checks,
    checking: () => state.script !== state.analyzed,
    selectedLine: () => state.selected,
    loadMessage: () => state.message,
    loadError: () => state.error,
    choices: () => state.choices.map((choice) => choice.path),
    canUndo: () => state.replaced !== null,
    exportOptions: () => state.options,
    setScript: (text) => {
      state.script = text;
    },
    loadFiles: async (files) => {
      const scripts = files.filter((file) => /\.m?js$/i.test(file.path));
      const first = scripts[0];

      if (!first) {
        state.error = 'That didn’t include a workflow script.';
      } else if (scripts.length === 1) {
        replace(await first.file.text(), `Loaded ${first.path}.`);
      } else {
        state.choices = scripts;
        state.message = `Found ${scripts.length} workflow scripts. Pick one below.`;
      }
    },
    choose: async (path) => {
      const choice = state.choices.find((candidate) => candidate.path === path);
      if (choice) replace(await choice.file.text(), `Loaded ${choice.path}.`);
    },
    useSample: () => replace(sample, 'Loaded the sample workflow.'),
    startBlank: () => replace(blankWorkflow, 'Started a blank workflow.'),
    removeCodeFence: () => {
      const text = stripCodeFence(state.script);
      if (text === null) return false;
      replace(text, 'Removed the code fence around the script.');

      return true;
    },
    undoLoad: () => {
      if (state.replaced === null) return;
      state.script = state.replaced;
      state.replaced = null;
      state.message = 'Restored your previous script.';
    },
    reveal: (line) => {
      state.selected = line;
      state.revealed.push(line);
    },
    setExportOptions: (options) => {
      state.options = options;
    },
    catchUp: () => {
      const result = analyzeWorkflow(state.script);
      if (result.ok) {
        state.diagram = result;
        state.parseError = null;
      } else {
        state.parseError = result.error;
      }
      state.checks = checkWorkflow(state.script);
      state.analyzed = state.script;

      return Promise.resolve();
    },
    settled: () => Promise.resolve(),
  };
  state.checks = checkWorkflow(sample);

  const tools = toModelContextTools('workflow-visualizer', createWebMcpTools(page));
  const options = { signal: new AbortController().signal };

  return {
    state,
    call: (async (name: string, input: object = {}) => {
      const tool = tools.find((candidate) => candidate.name === `workflow_visualizer_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, options);
    }) as never,
  };
};

describe('workflow visualizer WebMCP tools', () => {
  it('reads the script, the verdict, the agents, and the export settings', async () => {
    const { call } = setUp();

    const result = await call<Answer & { script: string }>('get_workflow');

    expect(result.script).toBe(sample);
    expect(result.workflow?.name).toBe('review-changed-files');
    expect(result.summary).toMatchObject({ agentCalls: 4, fanOuts: 2 });
    expect(result.verdict).toMatchObject({
      headline: 'No errors found',
      tone: 'good',
      toneLabel: 'Looks good',
      detail: 'The checks read the script without running it.',
      errors: 0,
      warnings: 0,
    });
    expect(result.verdict.steps.join(' ')).toContain('.claude/workflows/');
    expect(result.agents.map((agent) => agent.title)).toContain('List changed files');
    expect(result.export.file).toMatchObject({
      ok: true,
      fileName: 'review-changed-files.codex.mjs',
    });
    expect(result.export.claudeModels.map((model) => model.name)).toEqual([
      'haiku',
      'sonnet',
      'opus',
      'inherit',
    ]);
  });

  it('reads the diagram as steps in order', async () => {
    const { call } = setUp();

    const result = await call<{ steps: { kind: string }[] }>('get_diagram');

    expect(result.steps.some((step) => step.kind === 'phase')).toBe(true);
  });

  it('replaces the script and returns the analysis it now shows', async () => {
    const { call, state } = setUp();

    const result = await call('set_script', { script: small });

    expect(state.script).toBe(small);
    expect(result.upToDate).toBe(true);
    expect(result.summary.agentCalls).toBe(1);
    expect(result.workflow?.name).toBe('count-todos');
    expect(result.agents).toEqual([
      { line: 3, title: 'Count TODOs', model: 'haiku', effort: null, phase: null },
    ]);
  });

  it('keeps the last diagram when the new script does not parse', async () => {
    const { call } = setUp();
    await call('set_script', { script: small });

    const result = await call('set_script', { script: `${small}const broken = ;\n` });

    expect(result.diagramIsStale).toBe(true);
    expect(result.parseError?.line).toBe(5);
    expect(result.workflow?.name).toBe('count-todos');
    expect(result.verdict.headline).toBe('1 error to fix');
    expect(result.export.file.ok).toBe(false);
  });

  it('loads one script, and undo brings the replaced one back', async () => {
    const { call, state } = setUp();

    const loaded = await call('load_files', {
      files: [{ path: 'a/small.workflow.js', text: small }],
    });

    expect(loaded.ok).toBe(true);
    expect(loaded.load).toMatchObject({ message: 'Loaded a/small.workflow.js.', canUndo: true });
    expect(loaded.workflow?.name).toBe('count-todos');

    const undone = await call('undo_load');

    expect(undone.ok).toBe(true);
    expect(state.script).toBe(sample);
    expect(undone.workflow?.name).toBe('review-changed-files');
  });

  it('asks which of several scripts to load, then loads the one picked', async () => {
    const { call } = setUp();

    const listed = await call('load_files', {
      files: [
        { path: 'one.js', text: small },
        { path: 'two.js', text: other },
        { path: 'notes.md', text: 'ignored' },
      ],
    });

    expect(listed.load.choices).toEqual(['one.js', 'two.js']);
    expect(listed.workflow?.name).toBe('review-changed-files');

    const picked = await call('choose_file', { path: 'two.js' });

    expect(picked.ok).toBe(true);
    expect(picked.workflow?.name).toBe('other-flow');
    expect(picked.load.choices).toEqual([]);
  });

  it('says why a file was not loaded, and why a choice is not valid', async () => {
    const { call, state } = setUp();

    await expect(
      call('load_files', { files: [{ path: 'notes.md', text: 'hello' }] }),
    ).resolves.toMatchObject({ ok: false, error: expect.stringContaining('workflow script') });
    expect(state.script).toBe(sample);

    await expect(call('choose_file', { path: 'x.js' })).resolves.toMatchObject({ ok: false });
    await call('load_files', {
      files: [
        { path: 'one.js', text: small },
        { path: 'two.js', text: other },
      ],
    });
    await expect(call('choose_file', { path: 'three.js' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('one.js, two.js'),
    });
  });

  it('loads the sample and refuses to undo when nothing was replaced', async () => {
    const { call } = setUp();

    await expect(call('undo_load')).resolves.toMatchObject({ ok: false });

    await call('set_script', { script: small });
    const result = await call('load_sample');

    expect(result.workflow?.name).toBe('review-changed-files');
    expect(result.load).toMatchObject({ message: 'Loaded the sample workflow.', canUndo: true });
  });

  it('starts blank, says what to do about the errors, and undo brings the script back', async () => {
    const { call, state } = setUp();

    const blank = await call('start_blank');

    expect(state.script).toBe(blankWorkflow);
    expect(blank.verdict).toMatchObject({ headline: 'Nothing to run yet', tone: null });
    expect(blank.load).toMatchObject({ message: 'Started a blank workflow.', canUndo: true });

    const broken = await call('set_script', { script: `${small}const broken = ;\n` });

    expect(broken.verdict).toMatchObject({ tone: 'problem', toneLabel: 'Needs a fix', errors: 1 });
    expect(broken.verdict.steps[0]).toContain('line 5');

    await call('undo_load');
    expect(state.script).toBe(sample);
  });

  it('removes a code fence around the script, and says when there is none', async () => {
    const { call, state } = setUp();

    await expect(call('remove_code_fence')).resolves.toMatchObject({ ok: false });

    await call('set_script', { script: `\`\`\`js\n${small}\`\`\`` });
    const result = await call('remove_code_fence');

    expect(result.ok).toBe(true);
    expect(state.script).toBe(small);
    expect(result.parseError).toBeNull();
    expect(result.workflow?.name).toBe('count-todos');
  });

  it('reveals a line, and refuses one past the end of the script', async () => {
    const { call, state } = setUp();

    const shown = await call<{ ok: boolean; selectedLine: number; text: string }>('reveal_line', {
      line: 1,
    });

    expect(shown).toMatchObject({ ok: true, selectedLine: 1 });
    expect(shown.text).toBe(sample.split('\n')[0]);
    expect(state.revealed).toEqual([1]);

    const missed = await call('reveal_line', { line: 10_000 });

    expect(missed.ok).toBe(false);
    expect(missed.error).toContain('lines');
    expect(state.revealed).toEqual([1]);
    await expect(call('reveal_line', { line: 0 })).resolves.toMatchObject({ ok: false });
  });

  it('maps models, the sandbox, and network access into the generated file', async () => {
    const { call } = setUp();

    const result = await call('set_export_options', {
      models: { sonnet: 'gpt-test-model' },
      networkAccessEnabled: true,
    });

    expect(result.export.options).toMatchObject({
      models: { sonnet: 'gpt-test-model' },
      sandboxMode: 'workspace-write',
      networkAccessEnabled: true,
    });

    const file = await call<{ ok: boolean; text: string }>('get_codex_script');

    expect(file.text).toContain("sonnet: 'gpt-test-model',");
    expect(file.text).toContain('networkAccessEnabled: true,');

    const readOnly = await call('set_export_options', { sandboxMode: 'read-only' });

    expect(readOnly.export.options.models).toEqual({ sonnet: 'gpt-test-model' });
    expect(readOnly.export.file.notes?.map((note) => note.feature)).toContain('Sandbox');
  });

  it('refuses a model the script does not use and network access outside workspace-write', async () => {
    const { call, state } = setUp();

    await expect(call('set_export_options', { models: { gemini: 'x' } })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('haiku, sonnet, opus, inherit'),
    });
    await expect(
      call('set_export_options', { sandboxMode: 'read-only', networkAccessEnabled: true }),
    ).resolves.toMatchObject({ ok: false });
    await expect(call('set_export_options', { sandboxMode: 'anything' })).resolves.toMatchObject({
      ok: false,
    });
    expect(state.options).toEqual(defaultCodexExportOptions);
  });

  it('returns why a script cannot be converted', async () => {
    const { call } = setUp();
    await call('set_script', { script: `${small}const broken = ;\n` });

    const result = await call<{ ok: boolean; error: string }>('get_codex_script');

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Can’t convert this script');
    // The parser's words stop at a bracket, and the sentence still has to end.
    expect(result.error).toMatch(/\.$/);
  });
});
