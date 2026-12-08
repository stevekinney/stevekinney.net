import { describe, expect, it } from 'vitest';

import { toModelContextTools } from '$lib/experiments/web-mcp/tools';

import { sampleSkill } from './sample-skill';
import { blankDocument, normalizePastedSkill, pickSkillFiles } from './skill-document';
import type { DraftKey, SkillDocument, SkillOptions, Target } from './skill-document';
import { applyDraft } from './skill-fields';
import { analyzeSkill, parseDraft, readSkillFiles } from './workbench';
import { createWebMcpTools } from './web-mcp-tools';
import type { SkillEditorPage } from './web-mcp-tools';

const options: SkillOptions = {
  context: ['fork'],
  shell: ['bash', 'powershell'],
  effort: ['low', 'high'],
  products: ['codex'],
};

const load = (text: string): SkillDocument => {
  const result = readSkillFiles({
    skill: { path: 'release-notes/SKILL.md', text },
    openai: null,
    directoryName: null,
  });
  if (!result.ok) throw new Error(result.message);

  return result.document;
};

type Answer = {
  ok: boolean;
  error?: string;
  index?: number;
  status?: string;
  notes?: string[];
  verdict: {
    headline: string;
    tone: string | null;
    toneLabel: string | null;
    detail: string | null;
    steps: string[];
    issues: { message: string }[];
  };
  history: { canUndo: boolean; canRedo: boolean };
  fieldIssues: Record<string, { message: string }[]>;
  files: { path: string; fileName: string; text: string }[];
  fields: { key: string; value: unknown; options?: string[] }[];
  notWritten: string[];
  body: string;
  target: Target;
};

const setUp = (): {
  call: (name: string, input?: object) => Promise<Answer>;
  state: { skill: SkillDocument; target: Target; draftErrors: Partial<Record<DraftKey, string>> };
} => {
  const state = {
    skill: load(sampleSkill),
    target: 'claude' as Target,
    draftErrors: {} as Partial<Record<DraftKey, string>>,
  };
  let status: string | null = null;
  let error: string | null = null;
  let notes: string[] = [];
  const undoStack: SkillDocument[] = [];
  const redoStack: SkillDocument[] = [];

  const page: SkillEditorPage = {
    options,
    skill: () => state.skill,
    target: () => state.target,
    draftErrors: () => state.draftErrors,
    load: () => ({ busy: false, status, error, notes }),
    update: (next) => {
      undoStack.push(state.skill);
      redoStack.length = 0;
      state.skill = next;
    },
    updateDraft: (key, text) => {
      const parsed = parseDraft(key, text);
      state.skill = applyDraft(state.skill, key, text, parsed);
      state.draftErrors = { ...state.draftErrors, [key]: parsed.ok ? undefined : parsed.message };

      return Promise.resolve();
    },
    setTarget: (target) => {
      state.target = target;
    },
    loadSample: () => {
      state.skill = load(sampleSkill);
      status = 'Loaded the sample skill.';
    },
    startBlank: () => {
      state.skill = blankDocument();
      status = 'Started a blank skill.';
    },
    loadFiles: async (files) => {
      error = null;
      const picked = pickSkillFiles(
        files.map(({ path, text }) => ({ path, file: new File([text], path) })),
      );
      const result = readSkillFiles(
        {
          skill: picked.skill
            ? { path: picked.skill.path, text: await picked.skill.file.text() }
            : null,
          openai: picked.openai
            ? { path: picked.openai.path, text: await picked.openai.file.text() }
            : null,
          directoryName: picked.directoryName,
        },
        state.skill,
      );
      if (!result.ok) {
        error = `${result.message} Nothing was changed.`;

        return;
      }
      if (result.target) state.target = result.target;
      state.skill = result.document;
      status = 'Loaded.';
      notes = picked.otherFiles > 0 ? [`${picked.otherFiles} other file`] : [];
    },
    loadPasted: async (text) => {
      const pasted = normalizePastedSkill(text);
      if (pasted.error) {
        error = pasted.error;

        return false;
      }
      await page.loadFiles([{ path: 'SKILL.md', text: pasted.text }]);
      notes = [...pasted.notes, ...notes];

      return error === null;
    },
    history: () => ({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 }),
    undo: () => {
      const previous = undoStack.pop();
      if (!previous) return false;
      redoStack.push(state.skill);
      state.skill = previous;

      return true;
    },
    redo: () => {
      const next = redoStack.pop();
      if (!next) return false;
      undoStack.push(state.skill);
      state.skill = next;

      return true;
    },
    analyze: () => Promise.resolve(analyzeSkill(state.skill, state.target)),
    settled: () => Promise.resolve(),
  };
  const tools = toModelContextTools('skill-editor', createWebMcpTools(page));
  const signal = new AbortController().signal;

  return {
    state,
    call: (name, input = {}) => {
      const tool = tools.find((candidate) => candidate.name === `skill_editor_${name}`);
      if (!tool) throw new Error(`No tool named ${name}.`);

      return tool.execute(input, { signal }) as Promise<Answer>;
    },
  };
};

describe('skill editor WebMCP tools', () => {
  it('reads the fields, the verdict, and the files', async () => {
    const { call } = setUp();

    const result = await call('get_skill');

    expect(result.verdict.headline).toBe('Ready for Claude Code');
    expect(result.fields.find((field) => field.key === 'name')?.value).toBe('release-notes');
    expect(result.fields.find((field) => field.key === 'context')?.options).toEqual(['fork']);
    expect(result.files[0]?.path).toBe('release-notes/SKILL.md');
    expect(result.body).toContain('#');
  });

  it('sets a field and returns the new verdict', async () => {
    const { call } = setUp();

    const bad = await call('set_field', { key: 'name', value: 'Release Notes' });
    expect(bad.verdict.headline).toBe('Ready for Claude Code');
    expect(bad.verdict.detail).toContain('1 warning');
    expect(bad.fieldIssues.name?.[0]?.message).toContain('Use lowercase letters');

    const fixed = await call('set_field', { key: 'name', value: 'changelog-entry' });
    expect(fixed.verdict.headline).toBe('Ready for Claude Code');
    expect(fixed.files[0]?.text).toContain('name: changelog-entry');
  });

  it('writes a list from an array and removes it when empty', async () => {
    const { call } = setUp();

    const added = await call('set_field', { key: 'disallowed-tools', value: ['Write'] });
    expect(added.files[0]?.text).toContain('disallowed-tools:\n  - Write\n');

    const cleared = await call('set_field', { key: 'disallowed-tools', value: [] });
    expect(cleared.files[0]?.text).not.toContain('disallowed-tools');
  });

  it('refuses a field the target does not show, a wrong value shape, and a bad choice', async () => {
    const { call, state } = setUp();

    await expect(
      call('set_field', { key: 'interface.display_name', value: 'x' }),
    ).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('set_target'),
    });
    await expect(call('set_field', { key: 'allowed-tools', value: 'Read' })).resolves.toMatchObject(
      {
        ok: false,
      },
    );
    await expect(call('set_field', { key: 'context', value: 'sideways' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('fork'),
    });
    await expect(
      call('set_field', { key: 'user-invocable', value: 'maybe' }),
    ).resolves.toMatchObject({
      ok: false,
    });
    await expect(call('set_field', { key: 'hooks', value: 'x' })).resolves.toMatchObject({
      ok: false,
    });
    expect(state.skill.frontmatter.context).toBeUndefined();
  });

  it('refuses a pre-approved rule the rule editor would not add', async () => {
    const { call } = setUp();

    const result = await call('set_field', { key: 'allowed-tools', value: ['mcp__'] });

    expect(result.ok).toBe(false);
  });

  it('refuses to remove EndConversation, as the page disables its checkbox, and dedupes rules', async () => {
    const { call, state } = setUp();

    await expect(
      call('set_field', { key: 'disallowed-tools', value: ['Write', 'EndConversation'] }),
    ).resolves.toMatchObject({ ok: false, error: expect.stringContaining('EndConversation') });
    expect(state.skill.frontmatter['disallowed-tools']).toBeUndefined();

    const deduped = await call('set_field', { key: 'disallowed-tools', value: ['Write', 'Write'] });
    expect(deduped.files[0]?.text).toContain('disallowed-tools:\n  - Write\n');
    expect(deduped.fieldIssues['disallowed-tools']).toBeUndefined();

    const scoped = await call('set_field', { key: 'disallowed-tools', value: ['Bash(rm *)'] });
    expect(scoped.fieldIssues['disallowed-tools']?.[0]?.message).toContain('removes all of');
  });

  it('refuses text past the size the page would read', async () => {
    const { call } = setUp();

    await expect(call('set_body', { body: 'x'.repeat(1_000_001) })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('sets the body and the folder name', async () => {
    const { call } = setUp();

    const body = await call('set_body', { body: 'one\ntwo' });
    expect(body.files[0]?.text.endsWith('one\ntwo\n')).toBe(true);

    const folder = await call('set_folder_name', { folderName: 'other-folder' });
    expect(folder.files[0]?.path).toBe('other-folder/SKILL.md');

    const reset = await call('set_folder_name', { folderName: '' });
    expect(reset.files[0]?.path).toBe('release-notes/SKILL.md');
  });

  it('keeps invalid YAML in the draft and reports its error', async () => {
    const { call } = setUp();

    const good = await call('set_draft', { key: 'metadata', yaml: 'version: "2"' });
    expect(good.files[0]?.text).toContain('version:');

    const broken = await call('set_draft', { key: 'metadata', yaml: 'a: [' });
    expect(broken.fieldIssues.metadata?.length).toBeGreaterThan(0);

    await call('set_target', { target: 'codex' });
    await expect(call('set_draft', { key: 'hooks', yaml: 'x: 1' })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('edits Codex tool dependencies as rows', async () => {
    const { call } = setUp();

    await expect(call('add_tool_dependency')).resolves.toMatchObject({ ok: false });
    await call('set_target', { target: 'codex' });

    const added = await call('add_tool_dependency', { type: 'mcp' });
    expect(added.index).toBe(0);
    expect(added.verdict.headline).toBe('1 error to fix');

    await call('set_tool_dependency', { index: 0, key: 'value', text: 'docs' });
    const filled = await call('set_tool_dependency', {
      index: 0,
      key: 'url',
      text: 'https://example.com/mcp',
    });
    expect(filled.verdict.headline).toBe('Ready for Codex');
    expect(filled.files.find((file) => file.fileName === 'openai.yaml')?.text).toBe(
      'dependencies:\n  tools:\n    - type: mcp\n      value: docs\n      url: https://example.com/mcp\n',
    );

    await expect(
      call('set_tool_dependency', { index: 3, key: 'url', text: 'x' }),
    ).resolves.toMatchObject({ ok: false });

    const removed = await call('remove_tool_dependency', { index: 0 });
    expect(removed.files).toHaveLength(1);
    await expect(call('remove_tool_dependency', { index: 0 })).resolves.toMatchObject({
      ok: false,
    });
  });

  it('switches target, leaving Claude-only fields out of the Codex export', async () => {
    const { call } = setUp();

    await call('set_field', { key: 'when_to_use', value: 'Also on release labels.' });
    const codex = await call('set_target', { target: 'codex' });

    expect(codex.verdict.headline).toBe('Ready for Codex');
    expect(codex.notWritten).toContain('when_to_use');
    expect(codex.files[0]?.text).not.toContain('when_to_use');

    const back = await call('set_target', { target: 'claude' });
    expect(back.files[0]?.text).toContain('when_to_use');
  });

  it('starts blank and loads the sample again', async () => {
    const { call } = setUp();

    const blank = await call('start_blank');
    expect(blank.verdict.headline).toBe('Nothing to check yet');
    expect(blank.status).toBe('Started a blank skill.');

    const sample = await call('load_sample');
    expect(sample.verdict.headline).toBe('Ready for Claude Code');
  });

  it('loads a skill folder from text and switches target', async () => {
    const { call, state } = setUp();

    const loaded = await call('load_skill_files', {
      files: [
        {
          path: 'pdf-forms/SKILL.md',
          contents:
            '---\nname: pdf-forms\ndescription: Fills PDF forms. Use when someone mentions a PDF form.\n---\n\nBody.\n',
        },
        {
          path: 'pdf-forms/agents/openai.yaml',
          contents: 'policy:\n  allow_implicit_invocation: false\n',
        },
        { path: 'pdf-forms/scripts/fill.py', contents: 'print(1)' },
      ],
    });

    expect(loaded.ok).toBe(true);
    expect(loaded.notes).toEqual(['1 other file']);
    expect(state.target).toBe('codex');
    expect(loaded.files.map((file) => file.path)).toEqual([
      'pdf-forms/SKILL.md',
      'pdf-forms/agents/openai.yaml',
    ]);
  });

  it('reports files that do not parse and keeps the current skill', async () => {
    const { call, state } = setUp();
    const before = state.skill;

    const result = await call('load_skill_files', {
      files: [{ path: 'SKILL.md', contents: '---\nname: [\n---\n' }],
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Nothing was changed.');
    expect(state.skill).toBe(before);
  });

  it('returns the text of one exported file, and says when there is none', async () => {
    const { call } = setUp();

    const file = await call('get_export_file', { fileName: 'SKILL.md' });
    expect(file).toMatchObject({ ok: true, path: 'release-notes/SKILL.md' });
    expect(
      (file as unknown as { text: string }).text.startsWith('---\nname: release-notes\n'),
    ).toBe(true);

    const missing = await call('get_export_file', { fileName: 'openai.yaml' });
    expect(missing).toMatchObject({ ok: false, error: expect.stringContaining('SKILL.md') });
  });

  it('answers with the page’s own words: tone, detail, and what to do next', async () => {
    const { call } = setUp();

    const ready = await call('get_skill');
    expect(ready.verdict).toMatchObject({ tone: 'good', toneLabel: 'Looks good' });
    expect(ready.verdict.steps[0]).toBe(
      'Copy or download `SKILL.md` below and save it as `.claude/skills/release-notes/SKILL.md`.',
    );

    const bad = await call('set_field', { key: 'name', value: 'Release Notes' });
    expect(bad.verdict).toMatchObject({ tone: 'caution', toneLabel: 'Worth a look' });
    expect(bad.verdict.steps.join(' ')).toContain('warning');

    const blank = await call('start_blank');
    expect(blank.verdict.tone).toBeNull();
    expect(blank.verdict.steps[0]).toContain('paste a `SKILL.md`');
  });

  it('loads pasted text, cleaning up a code fence and saying so', async () => {
    const { call, state } = setUp();

    const result = await call('paste_skill', {
      text: '```markdown\n---\nname: pdf-forms\ndescription: Fills PDF forms. Use when someone mentions a PDF form.\n---\n\nBody.\n```',
    });

    expect(result.ok).toBe(true);
    expect(result.notes).toEqual(['Removed the code fence around what you pasted.']);
    expect(state.skill.frontmatter.name).toBe('pdf-forms');
  });

  it('refuses empty or unclosed pasted text and keeps the current skill', async () => {
    const { call, state } = setUp();
    const before = state.skill;

    await expect(call('paste_skill', { text: '  \n' })).resolves.toMatchObject({
      ok: false,
      error: 'Paste a `SKILL.md` first.',
    });
    await expect(call('paste_skill', { text: '---\nname: x\n' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('never closes'),
    });
    expect(state.skill).toBe(before);
  });

  it('undoes and redoes, and says when there is nothing to do', async () => {
    const { call, state } = setUp();

    await expect(call('undo_edit')).resolves.toMatchObject({ ok: false });
    await call('set_field', { key: 'name', value: 'changed' });
    expect(state.skill.frontmatter.name).toBe('changed');

    const undone = await call('undo_edit');
    expect(undone.history).toEqual({ canUndo: false, canRedo: true });
    expect(state.skill.frontmatter.name).toBe('release-notes');

    const redone = await call('redo_edit');
    expect(redone.history).toEqual({ canUndo: true, canRedo: false });
    expect(state.skill.frontmatter.name).toBe('changed');
    await expect(call('redo_edit')).resolves.toMatchObject({ ok: false });
  });
});
