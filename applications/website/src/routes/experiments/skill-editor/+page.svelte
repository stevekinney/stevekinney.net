<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import { onMount, tick, untrack } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import { readEditorFile } from '$lib/experiments/dropped-files';
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import type { FieldIssue } from '$lib/experiments/editor-fields/field-issue';
  import TargetToggle from '$lib/experiments/editor-fields/target-toggle.svelte';
  import TextField from '$lib/experiments/editor-fields/text-field.svelte';
  import {
    canRedo,
    canUndo,
    createHistory,
    recordEdit,
    redo,
    undo,
  } from '$lib/experiments/edit-history';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';
  import HistoryButtons from '$lib/experiments/history-buttons.svelte';
  import MarkdownEditor from '$lib/experiments/markdown-editor.svelte';
  import PasteBox from '$lib/experiments/paste-box.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import ExportFileCard from './export-file.svelte';
  import { experiment } from './experiment';
  import SkillField from './skill-field.svelte';
  import { checkFields } from './skill-checks';
  import {
    blankDocument,
    effectiveDirectory,
    draftKeys,
    isBlankSkill,
    MAXIMUM_FILE_SIZE,
    normalizePastedSkill,
    notWrittenFor,
    pickSkillFiles,
    targetNames,
    unknownKeys,
  } from './skill-document';
  import type { DraftKey, SkillDocument, SkillResults, Target } from './skill-document';
  import { applyDraft, fieldsFor, groupOrder, groups, isFieldSet, readText } from './skill-fields';
  import type { FieldDefinition, GroupId } from './skill-fields';
  import { editGroup, historyShortcut, sameSkill } from './skill-history';
  import SkillVerdict from './skill-verdict.svelte';

  type Workbench = typeof import('./workbench');

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/skill-editor` },
  ]);

  const RECOMMENDED_LINES = 500;

  // The page starts with the sample, and the server's results for it, so the
  // verdict and the export are there before any script runs.
  // Every edit and load is a step in the history, so any of them can be undone.
  let history = $state.raw(
    untrack(() =>
      createHistory<SkillDocument>(structuredClone(data.sample), { equals: sameSkill }),
    ),
  );
  const skill = $derived(history.present);
  let target = $state<Target>('claude');
  let computed = $state.raw<SkillResults | null>(null);
  let workbench = $state.raw<Workbench | null>(null);
  let mounted = $state(false);
  let draftErrors = $state<Partial<Record<DraftKey, string>>>({});

  let loading = $state(false);

  const pastePlaceholder = '---\nname: release-notes\ndescription: …\n---';
  let loadStatus = $state<string | null>(null);
  /** What the last sample, blank, undo, or redo did. File loads report through `loadStatus`. */
  let startMessage = $state<string | null>(null);
  let loadError = $state<string | null>(null);
  // Which control the last load came from, so its message sits under that control and not the other.
  let loadFrom = $state<'drop' | 'paste'>('drop');
  let loadNotes = $state<string[]>([]);

  const loadWorkbench = (): Promise<Workbench> => import('./workbench');

  onMount(() => {
    mounted = true;
    let cancelled = false;

    void loadWorkbench().then((module) => {
      if (!cancelled) workbench = module;
    });

    return () => {
      cancelled = true;
    };
  });

  // Typing is checked after a short pause; a new target or a loaded file at once,
  // so the export never shows the previous skill or target.
  let checkImmediately = true;
  let checking = $state(false);

  $effect(() => {
    const current = skill;
    const currentTarget = target;
    const bench = workbench;
    if (!bench) return;

    const check = (): void => {
      computed = bench.analyzeSkill(current, currentTarget);
      checking = false;
    };

    if (checkImmediately || untrack(() => computed?.target) !== currentTarget) {
      checkImmediately = false;
      check();

      return;
    }

    checking = true;
    const timer = setTimeout(check, 150);

    return () => clearTimeout(timer);
  });

  const results = $derived(
    computed && computed.target === target ? computed : data.initial[target],
  );

  const verdictIssues = $derived([
    ...results.issues,
    ...Object.values(draftErrors).flatMap((message) =>
      message ? [{ severity: 'error' as const, message }] : [],
    ),
  ]);
  const ownIssues = $derived(checkFields(skill, target));
  const issuesFor = (key: string): FieldIssue[] => [
    ...(results.fieldIssues[key] ?? []),
    ...(ownIssues[key] ?? []),
    ...(key in draftErrors && draftErrors[key as DraftKey]
      ? [{ severity: 'error' as const, message: draftErrors[key as DraftKey] ?? '' }]
      : []),
  ];

  const notWritten = $derived(notWrittenFor(skill, target));
  const kept = $derived(unknownKeys(skill));
  const directory = $derived(effectiveDirectory(skill));
  const skillFile = $derived(results.files[0]);
  const lineCount = $derived(skillFile ? skillFile.text.split('\n').length : 0);
  const bodyLineCount = $derived(skill.body === '' ? 0 : skill.body.split('\n').length);

  const commit = (next: SkillDocument, group?: string): void => {
    history = recordEdit(history, next, { at: Date.now(), group });
  };

  const update = (next: SkillDocument): void => {
    startMessage = null;
    commit(next, editGroup(skill, next));
  };

  // The structured fields keep their YAML text in the document, so a step back can bring back
  // text that doesn't parse. Its error is worked out again, not remembered.
  const syncDraftErrors = (): void => {
    const next: Partial<Record<DraftKey, string>> = {};
    for (const key of draftKeys) {
      const parsed = workbench?.parseDraft(key, skill.drafts[key]);
      if (parsed && !parsed.ok) next[key] = parsed.message;
    }
    draftErrors = next;
  };

  // A file load can switch the target, and the document it replaces was written for the old one.
  // The target is recorded against the loaded document, so undoing or redoing that load brings it back.
  const loadTargets = new WeakMap<SkillDocument, { before: Target; after: Target }>();

  const stepHistory = (next: typeof history, message: string, direction: 'undo' | 'redo'): void => {
    if (next === history) return;

    const crossed = loadTargets.get(direction === 'undo' ? history.present : next.present);
    if (crossed) target = direction === 'undo' ? crossed.before : crossed.after;

    checkImmediately = true;
    history = next;
    syncDraftErrors();
    loadError = null;
    loadNotes = [];
    loadStatus = null;
    startMessage = message;
  };

  const undoEdit = (): void => stepHistory(undo(history), 'Undid the last change.', 'undo');
  const redoEdit = (): void => stepHistory(redo(history), 'Redid the change.', 'redo');

  const takesTyping = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor',
    ) !== null;

  // Inside a text box the browser's own undo applies, so the shortcut only works outside one.
  const handleKeydown = (event: KeyboardEvent): void => {
    if (!mounted || event.defaultPrevented || takesTyping(event.target)) return;

    const action = historyShortcut(event);
    if (!action) return;

    event.preventDefault();
    if (action === 'undo') undoEdit();
    else redoEdit();
  };

  const updateDraft = (key: DraftKey, text: string): void => {
    if (!workbench) return;

    const parsed = workbench.parseDraft(key, text);
    commit(applyDraft(skill, key, text, parsed), `draft.${key}`);
    startMessage = null;
    draftErrors = { ...draftErrors, [key]: parsed.ok ? undefined : parsed.message };
  };

  const replaceDocument = (
    next: SkillDocument,
    status: { loaded?: string; started?: string },
  ): void => {
    checkImmediately = true;
    commit(next);
    syncDraftErrors();
    loadError = null;
    loadNotes = [];
    loadStatus = status.loaded ?? null;
    startMessage = status.started ?? null;
  };

  const startBlank = (): void =>
    replaceDocument(blankDocument(), { started: startingPointMessage('blank', 'skill') });
  const loadSample = (): void =>
    replaceDocument(structuredClone(data.sample), {
      started: startingPointMessage('sample', 'skill'),
    });

  const plural = (count: number, word: string): string =>
    `${count} ${word}${count === 1 ? '' : 's'}`;

  const readFile = async (
    file: SourceFile | null,
  ): Promise<{ path: string; text: string } | null> =>
    file ? { path: file.path, text: await readEditorFile(file.file) } : null;

  const loadFiles = async (
    source: Promise<SourceFile[]>,
    extraNotes: string[] = [],
    from: 'drop' | 'paste' = 'drop',
  ): Promise<void> => {
    if (loading) return;

    loading = true;
    loadFrom = from;
    loadError = null;
    loadStatus = null;
    startMessage = null;

    try {
      const files = await source;
      const picked = pickSkillFiles(files);

      if (!picked.skill && !picked.openai) {
        loadError =
          files.length === 0
            ? 'That was empty. Drop a `SKILL.md`, or the folder that holds one.'
            : 'That didn’t include a `SKILL.md`. Drop the file, or the skill’s folder.';

        return;
      }

      const tooBig = [picked.skill, picked.openai].find(
        (file) => file && file.file.size > MAXIMUM_FILE_SIZE,
      );
      if (tooBig) {
        loadError = `\`${tooBig.path}\` is over 1 MB, which is too big for a skill file. Nothing was changed.`;

        return;
      }

      const bench = workbench ?? (await loadWorkbench());
      const result = bench.readSkillFiles(
        {
          skill: await readFile(picked.skill),
          openai: await readFile(picked.openai),
          directoryName: picked.directoryName,
        },
        skill,
      );

      if (!result.ok) {
        loadError = `${result.message} Nothing was changed.`;

        return;
      }

      const targetBefore = target;
      if (result.target) target = result.target;

      // The drop zone shows its status as plain text, so the paths aren't backticked.
      const loadedNames = [picked.skill?.path, picked.openai?.path].filter(Boolean).join(' and ');
      const notes: string[] = [...extraNotes];
      if (result.foldedAlias) {
        notes.push(
          'The editor shows `disallowedTools` as `disallowed-tools`. The original file can still be exported unchanged.',
        );
      }
      if (picked.otherSkills > 0) {
        notes.push(
          `Found ${plural(picked.otherSkills, 'more skill')} in that folder. Drop one skill’s folder to edit another.`,
        );
      }
      if (picked.otherFiles > 0) {
        notes.push(
          `${plural(picked.otherFiles, 'other file')} in the folder ${picked.otherFiles === 1 ? 'isn’t' : 'aren’t'} edited here. Export writes only \`SKILL.md\` and \`agents/openai.yaml\`, so scripts and references stay where they are.`,
        );
      }

      replaceDocument(result.document, {
        loaded: `Loaded ${loadedNames}${result.target ? ` for ${targetNames[result.target]}` : ''}.`,
      });
      if (targetBefore !== target && history.present === result.document) {
        loadTargets.set(result.document, { before: targetBefore, after: target });
      }
      loadNotes = notes;
    } catch {
      loadError = 'Those files couldn’t be read. Try choosing them again.';
    } finally {
      loading = false;
    }
  };

  // What the page's WebMCP tools do beyond editing state: read files as a drop
  // would, and finish loading the workbench before they answer.
  const loadWorkbenchNow = async (): Promise<Workbench> => {
    workbench ??= await loadWorkbench();

    return workbench;
  };

  const loadSkillFiles = (files: { path: string; text: string }[]): Promise<void> =>
    loadFiles(
      Promise.resolve(
        files.map(({ path, text }) => ({
          path,
          file: new File([text], path.split('/').at(-1) ?? path),
        })),
      ),
    );

  // Pasted text goes through the same reader as a dropped file, so it gets the same checks and
  // the same messages.
  const loadPasted = async (text: string): Promise<boolean> => {
    if (loading) return false;

    const pasted = normalizePastedSkill(text);
    if (pasted.error) {
      loadFrom = 'paste';
      loadStatus = null;
      startMessage = null;
      loadNotes = [];
      loadError = pasted.error;

      return false;
    }

    await loadFiles(
      Promise.resolve([{ path: 'SKILL.md', file: new File([pasted.text], 'SKILL.md') }]),
      pasted.notes,
      'paste',
    );

    return loadError === null;
  };

  const updateDraftNow = async (key: DraftKey, text: string): Promise<void> => {
    await loadWorkbenchNow();
    updateDraft(key, text);
  };

  onMount(() =>
    connectWebMcpTools('skill-editor', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        options: data.options,
        skill: () => skill,
        target: () => target,
        draftErrors: () => draftErrors,
        load: () => ({
          busy: loading,
          status: loadStatus ?? startMessage,
          error: loadError,
          notes: [...loadNotes],
        }),
        update,
        updateDraft: updateDraftNow,
        setTarget: (next) => (target = next),
        loadSample,
        startBlank,
        loadFiles: loadSkillFiles,
        loadPasted,
        history: () => ({ canUndo: canUndo(history), canRedo: canRedo(history) }),
        undo: () => {
          const before = history;
          undoEdit();

          return history !== before;
        },
        redo: () => {
          const before = history;
          redoEdit();

          return history !== before;
        },
        analyze: async () => (await loadWorkbenchNow()).analyzeSkill(skill, target),
        settled: tick,
      });
    }),
  );

  const groupSummary = (group: GroupId): string => {
    const groupFields = fieldsFor(target, group);
    const set = groupFields.filter((field) => isFieldSet(skill, field)).length;
    const found = groupFields.flatMap((field) => issuesFor(field.key));
    const errors = found.filter((issue) => issue.severity === 'error').length;
    const warnings = found.filter((issue) => issue.severity === 'warning').length;

    return [
      set > 0 ? `${set} set` : null,
      errors > 0 ? plural(errors, 'error') : null,
      warnings > 0 ? plural(warnings, 'warning') : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const groupDescription = (group: GroupId): string | null => {
    const { description } = groups[group];
    if (!description) return null;

    return typeof description === 'function' ? description(target) : description;
  };
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

{#snippet fieldControl(field: FieldDefinition)}
  <SkillField
    {field}
    {skill}
    {target}
    options={data.options}
    issues={issuesFor(field.key)}
    ready={workbench !== null}
    onChange={update}
    onDraft={updateDraft}
  />
{/snippet}

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-3xl space-y-6 sm:space-y-10">
  <header class="space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Skill Editor
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Edit a <code>SKILL.md</code> and export the files for Claude Code or Codex.
    </p>
  </header>

  <section aria-label="Starting point" class="space-y-3">
    <StartingPoint
      noun="skill"
      onSample={loadSample}
      onBlank={startBlank}
      disabled={!mounted || loading}
      message={startMessage}
    >
      <HistoryButtons
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        onUndo={undoEdit}
        onRedo={redoEdit}
        disabled={!mounted || loading}
      />
    </StartingPoint>
    <p class="text-base text-slate-600 dark:text-slate-300">
      To work on a skill you already have,
      <a
        href="#load-heading"
        class="text-primary-700 dark:text-primary-300 underline underline-offset-2"
        >load or paste its file</a
      >.
    </p>
  </section>

  <TargetToggle
    value={target}
    onChange={(next) => (target = next)}
    name="skill-target"
    disabled={!mounted}
  />

  <section aria-label="Skill settings" class="space-y-5">
    {#each groupOrder[target] as group (group)}
      {#if group === 'essentials'}
        <div class="space-y-5">
          {#each fieldsFor(target, group) as field (field.key)}
            {@render fieldControl(field)}
            {#if field.key === 'name'}
              <TextField
                id="skill-directory"
                label="Folder name"
                value={skill.directoryName ?? ''}
                onChange={(value) =>
                  update({ ...skill, directoryName: value === '' ? null : value })}
                placeholder={readText(skill.frontmatter.name) || 'release-notes'}
                monospace
                hint={target === 'codex'
                  ? 'Use the same name as the skill. Leave this blank to use that name.'
                  : 'Matching the skill name keeps both portable. Leave this blank to use that name.'}
                issues={issuesFor('directory')}
              />
            {/if}
          {/each}
        </div>
        <SkillVerdict
          {target}
          issues={verdictIssues}
          {notWritten}
          {kept}
          blank={isBlankSkill(skill)}
          {directory}
          {checking}
          fileCount={results.files.length}
        />
      {:else}
        {@const summary = groupSummary(group)}
        {@const description = groupDescription(group)}
        <details
          class="group/skill-section rounded-lg border border-slate-200 dark:border-slate-700"
          data-group={group}
          open={groups[group].open}
        >
          <summary
            class="focus-visible:outline-primary-600 flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 dark:text-slate-100 dark:hover:bg-slate-800/60"
          >
            <span class="flex items-center gap-1.5">
              <ChevronRight
                aria-hidden="true"
                class="size-4 flex-none transition-transform group-open/skill-section:rotate-90"
              />
              {groups[group].title}
            </span>
            {#if summary}
              <span class="text-sm font-normal text-slate-500 dark:text-slate-400">{summary}</span>
            {/if}
          </summary>
          <div class="space-y-5 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
            {#if description}
              <p class="text-base text-slate-600 dark:text-slate-300">
                <CodeText text={description} />
              </p>
            {/if}
            {#each fieldsFor(target, group) as field (field.key)}
              {@render fieldControl(field)}
            {/each}
          </div>
        </details>
      {/if}
    {/each}
  </section>

  <details
    data-testid="body-section"
    class="group/skill-section rounded-lg border border-slate-200 dark:border-slate-700"
  >
    <summary
      class="focus-visible:outline-primary-600 flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 dark:hover:bg-slate-800/60"
    >
      <span class="flex items-center gap-1.5">
        <ChevronRight
          aria-hidden="true"
          class="size-4 flex-none text-slate-500 transition-transform group-open/skill-section:rotate-90"
        />
        <h2
          id="body-heading"
          class="text-base font-semibold text-balance text-slate-900 dark:text-white"
        >
          Body
        </h2>
      </span>
      <span class="text-sm text-slate-500 tabular-nums dark:text-slate-400"
        >{bodyLineCount.toLocaleString('en-US')} {bodyLineCount === 1 ? 'line' : 'lines'}</span
      >
    </summary>
    <div class="space-y-3 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
      <p id="body-hint" class="text-base text-slate-600 dark:text-slate-300">
        The procedure the agent follows once the skill loads: the steps and decisions, what it must
        not touch, and how to show the work is done. Every line should change a decision. Move long
        detail into reference files and say when to read each one.
        {#if target === 'claude'}
          <code>$ARGUMENTS</code> is what was typed after the skill’s name.
        {/if}
      </p>

      <MarkdownEditor
        bind:value={() => skill.body, (body) => update({ ...skill, body })}
        labelledBy="body-heading"
        describedBy="body-hint"
        placeholder="The steps the agent follows once the skill loads."
        rows={18}
      />
      <p
        data-testid="line-count"
        class={[
          'text-sm',
          lineCount > RECOMMENDED_LINES
            ? 'font-semibold text-amber-800 dark:text-amber-300'
            : 'text-slate-600 dark:text-slate-300',
        ]}
      >
        <code>SKILL.md</code> is {lineCount.toLocaleString('en-US')}
        {lineCount === 1 ? 'line' : 'lines'}.
        {lineCount > RECOMMENDED_LINES
          ? 'That’s over 500; move detail into reference files.'
          : 'Keep it under 500.'}
      </p>
    </div>
  </details>

  <section aria-labelledby="export-heading" class="space-y-4">
    <div class="space-y-1">
      <h2 id="export-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
        Export for {targetNames[target]}
      </h2>
      <p class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300">
        {#if target === 'claude'}
          Save it as <code>.claude/skills/{directory || 'your-skill'}/SKILL.md</code> in a project,
          or in <code>~/.claude/skills/</code> for yourself. Claude Code doesn’t read
          <code>agents/openai.yaml</code>, so this export leaves it out.
        {:else}
          Save it as <code>.agents/skills/{directory || 'your-skill'}/SKILL.md</code> in a
          repository (Codex looks from the working directory up to the repository root), or in
          <code>~/.agents/skills/</code> for every project. Codex reads
          <code>agents/openai.yaml</code> from the same folder.
          {#if results.files.length === 1}
            Set an option from <code>agents/openai.yaml</code> above to export that file too.
          {/if}
        {/if}
      </p>
    </div>
    {#if verdictIssues.some((issue) => issue.severity === 'error')}
      <p class="text-base text-red-700 dark:text-red-300">
        Review the errors above before using this export.
      </p>
    {/if}
    {#each results.files as file (file.path)}
      <ExportFileCard {file} disabled={!mounted} />
    {/each}
  </section>

  <section aria-labelledby="load-heading" class="space-y-4">
    <h2 id="load-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
      Load a skill
    </h2>
    <FileDropZone
      title="Drop a skill file or folder here"
      draggingTitle="Drop to load this skill"
      onFiles={loadFiles}
      busy={loading}
      progress="Reading the skill…"
      status={loadFrom === 'drop' ? loadStatus : null}
      error={loadFrom === 'drop' ? loadError : null}
      accept=".md,.markdown,.yaml,.yml"
      folders
      fileButtonLabel="Choose a file"
      enterFolder={(path) => !/(^|\/)(node_modules|\.git)$/.test(path)}
      captureWindowDrops
    >
      A folder can hold an <code>agents/openai.yaml</code> for Codex beside its
      <code>SKILL.md</code>; it’s read too. Other files, such as scripts and references, aren’t
      edited here and stay in your folder.
    </FileDropZone>

    <PasteBox
      label="Or paste a `SKILL.md`"
      action="Load pasted text"
      rows={8}
      placeholder={pastePlaceholder}
      onSubmit={loadPasted}
      message={loadFrom === 'paste' ? loadStatus : null}
      error={loadFrom === 'paste' ? loadError : null}
      disabled={!mounted || loading}
    >
      {#snippet help()}
        From a gist, a chat, or a pull request. A code fence around it is fine.
      {/snippet}
    </PasteBox>

    {#if loadNotes.length > 0}
      <div class="space-y-1.5">
        <p id="load-notes-heading" class="text-base font-semibold text-slate-900 dark:text-white">
          About what was loaded
        </p>
        <ul
          aria-labelledby="load-notes-heading"
          class="list-disc space-y-1 pl-5 text-sm [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300"
        >
          {#each loadNotes as note (note)}
            <li><CodeText text={note} /></li>
          {/each}
        </ul>
      </div>
    {/if}
  </section>

  <section aria-labelledby="notes-heading" class="space-y-2">
    <h2 id="notes-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
      Notes
    </h2>
    <ul class="list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
      <li>
        The verdict checks the file the export would write: the frontmatter schema for the target,
        the naming and description rules, unknown keys, and a <code>SKILL.md</code> over 500 lines.
      </li>
      <li>
        The notes under each field restate those rules where they apply and add a few of their own,
        such as unscoped <code>Bash</code>, a tool both pre-approved and removed, arguments the body
        never uses, and options that only matter with <code>context: fork</code>. Tips are
        suggestions; only errors break a rule.
      </li>
      <li>
        Fields one target doesn’t read stay in the editor when you switch, and come back when you
        switch back. Keys neither tool reads are written back unchanged.
      </li>
      <li>
        Undo and Redo step back through your edits and loads, so loading a file or the sample is
        never final, and undoing a load that switched the target switches it back. Outside a text
        box, Ctrl or Cmd+Z undoes and Shift+Ctrl or Shift+Cmd+Z redoes; inside one, the browser’s
        own undo applies.
      </li>
    </ul>
  </section>
</div>
