<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import { onMount, tick, untrack } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import { copyText } from '$lib/experiments/copy-text';
  import { downloadText } from '$lib/experiments/download-text';
  import {
    canRedo,
    canUndo,
    createHistory,
    recordEdit,
    redo,
    undo,
  } from '$lib/experiments/edit-history';
  import type { EditHistory } from '$lib/experiments/edit-history';
  import { readEditorFile } from '$lib/experiments/dropped-files';
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import type { FieldIssue } from '$lib/experiments/editor-fields/field-issue';
  import TargetToggle from '$lib/experiments/editor-fields/target-toggle.svelte';
  import TextField from '$lib/experiments/editor-fields/text-field.svelte';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';
  import HistoryButtons from '$lib/experiments/history-buttons.svelte';
  import MarkdownEditor from '$lib/experiments/markdown-editor.svelte';
  import PasteBox from '$lib/experiments/paste-box.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import ToolAccessEditor from '$lib/experiments/tool-rules/tool-access-editor.svelte';
  import { readToolAccess } from '$lib/experiments/tool-rules/tool-rules';
  import type { ToolAccess } from '$lib/experiments/tool-rules/tool-rules';
  import { url } from '@stevekinney/utilities/metadata';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import AgentField from './agent-field.svelte';
  import { code, draftIssues, emptyToolsIssue, ownChecks } from './checks';
  import CodexSkillsEditor from './codex-skills-editor.svelte';
  import {
    blankDocument,
    codexCheckedVersion,
    fieldPath,
    hasValue,
    isBlankAgent,
    keptAsIs,
    notWrittenFor,
    readValue,
    sampleDocument,
    switchTarget,
    targetLabels,
    writeToolList,
    writeValue,
  } from './document';
  import type { AgentDocument, FieldPath, Target } from './document';
  import ExportPanel from './export-panel.svelte';
  import { experiment } from './experiment';
  import { essentialsGroup, fieldGroups, fieldsFor } from './fields';
  import type { FieldDefinition } from './fields';
  import {
    changedGroup,
    restoredDrafts,
    sameSnapshot,
    undoShortcut,
    unfinishedDrafts,
  } from './history-snapshot';
  import type { EditorSnapshot } from './history-snapshot';
  import NoEffect from './no-effect.svelte';
  import { readPastedAgent } from './pasted-agent';
  import { agentVerdict, orderIssues } from './verdict-headline';
  import type { AgentReport, AgentSource, LoadedAgent } from './workbench';

  type Workbench = typeof import('./workbench');

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/agent-editor` },
  ]);

  const initialAgent = sampleDocument();

  let target = $state<Target>('claude');
  let agent = $state.raw<AgentDocument>(initialAgent);
  // The frontmatter of a loaded `.md` file, so its comments survive an export.
  let agentSource = $state.raw<AgentSource | null>(null);
  // While the document is the untouched sample, the prerendered reports are its answer.
  let pristine = $state(true);
  let report = $state.raw<AgentReport>(untrack(() => data.sample.claude));
  // The document the current report was built from, so the verdict can say it's catching up.
  let checkedAgent = $state.raw<AgentDocument>(initialAgent);

  // What's typed into each YAML or TOML field, which may not parse yet.
  let drafts = $state<Record<FieldPath, string>>({});
  let draftErrors = $state<Record<FieldPath, string>>({});

  // "Only the tools you check" with nothing checked writes no `tools` key, which
  // reads back as inheriting. This keeps the editor in the mode the person chose.
  let emptyAllowlist = $state(false);

  let interactive = $state(false);
  let workbench = $state.raw<Workbench | null>(null);
  let workbenchFailed = $state(false);
  let workbenchLoading: Promise<Workbench> | null = null;

  let loading = $state(false);
  // What the last sample, blank, or undo did. File loads use `loadMessage`, which the drop zone shows.
  let startMessage = $state<string | null>(null);
  let loadMessage = $state<string | null>(null);
  let loadError = $state<string | null>(null);
  // Which control the last load came from, so its message sits under that control and not the other.
  let loadFrom = $state<'drop' | 'paste'>('drop');
  let choices = $state.raw<SourceFile[]>([]);

  const snapshot = (): EditorSnapshot => ({
    agent,
    target,
    agentSource,
    emptyAllowlist,
    pristine,
    unfinished: unfinishedDrafts($state.snapshot(drafts), $state.snapshot(draftErrors)),
  });

  // Every change to the document is one entry, so Undo and Redo work for both tools.
  let history = $state.raw<EditHistory<EditorSnapshot>>(
    createHistory(untrack(snapshot), { equals: sameSnapshot }),
  );

  const record = (group?: string): void => {
    history = recordEdit(history, snapshot(), { at: Date.now(), group });
  };

  onMount(() => {
    interactive = true;
    workbenchLoading = import('./workbench');
    workbenchLoading
      .then((module) => {
        workbench = module;
      })
      .catch(() => {
        workbenchFailed = true;
      });
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('agent-editor', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        options: data.options,
        codexModels: data.suggestions.codexModels,
        document: () => agent,
        target: () => target,
        toolAccess: () => toolAccess,
        draftErrors: () => $state.snapshot(draftErrors),
        report: currentReport,
        history: () => ({ canUndo: canUndo(history), canRedo: canRedo(history) }),
        undo: undoEdit,
        redo: redoEdit,
        loadStatus: () => ({
          message: loadMessage ?? startMessage,
          error: loadError,
          choices: choices.map((choice) => choice.path),
          loading,
        }),
        ready: async () => {
          try {
            await workbenchLoading;
          } catch {
            return false;
          }
          return workbench !== null;
        },
        edit,
        changeTarget,
        setToolAccess,
        setStructured,
        startBlank,
        useSample,
        loadFiles: (files) =>
          loadFiles(
            Promise.resolve(
              files.map(({ path, text }) => ({
                file: new File([text], path.split('/').pop() ?? path),
                path,
              })),
            ),
          ),
        choose: async (path) => {
          const choice = choices.find((candidate) => candidate.path === path);
          if (choice) await pick(choice);
        },
        settled: tick,
      });
    }),
  );

  // Rechecks after a short pause in typing, and right away for a new target.
  $effect(() => {
    const current = { agent, target, agentSource, workbench };

    if (!current.workbench) {
      if (pristine) report = data.sample[current.target];
      return;
    }

    const loaded = current.workbench;
    const waiting = untrack(() => report.target === current.target);
    const timer = setTimeout(
      () => {
        report = loaded.buildReport(current.agent, current.target, current.agentSource);
        checkedAgent = current.agent;
      },
      waiting ? 150 : 0,
    );

    return () => clearTimeout(timer);
  });

  const checking = $derived(
    report.target !== target || (workbench === null ? !pristine : checkedAgent !== agent),
  );

  const own = $derived(ownChecks(agent, target, { codexModels: data.suggestions.codexModels }));

  const issuesFor = (field: FieldPath): FieldIssue[] => {
    const unparsed = unparsedIssues.filter((issue) => issue.field === field);

    // A blank form lists no missing fields, but text the reader typed that does not parse is theirs
    // to know about.
    if (blank) return unparsed;

    return [
      ...unparsed,
      ...(report.target === target ? (report.fieldIssues[field] ?? []) : []),
      ...own
        .filter((issue) => issue.field === field)
        .map(({ severity, message }) => ({ severity, message })),
    ];
  };

  const toolAccess = $derived.by((): ToolAccess => {
    const access = readToolAccess(agent.claude['tools'], agent.claude['disallowedTools']);

    return emptyAllowlist && access.mode === 'inherit' ? { ...access, mode: 'only' } : access;
  });

  const emptyTools = $derived(target === 'claude' ? emptyToolsIssue(toolAccess) : null);
  const toolIssues = $derived<FieldIssue[]>([
    ...(emptyTools ? [emptyTools] : []),
    ...issuesFor('claude.tools'),
    ...issuesFor('claude.disallowedTools'),
  ]);

  const setToolAccess = (next: ToolAccess): void => {
    emptyAllowlist = next.mode === 'only' && next.allowed.length === 0;
    const tools =
      next.mode === 'only' ? writeToolList(agent.claude['tools'], next.allowed) : undefined;
    const withTools = writeValue(agent, 'claude', 'tools', tools);

    edit(
      writeValue(
        withTools,
        'claude',
        'disallowedTools',
        writeToolList(agent.claude['disallowedTools'], next.blocked),
      ),
    );
  };

  const toolSummary = $derived.by(() => {
    const errors = toolIssues.filter((issue) => issue.severity === 'error').length;
    const warnings = toolIssues.filter((issue) => issue.severity === 'warning').length;
    const count = toolAccess.allowed.length;

    return [
      toolAccess.mode === 'only' ? `${count} ${count === 1 ? 'tool' : 'tools'}` : 'Every tool',
      toolAccess.blocked.length > 0 ? `${toolAccess.blocked.length} removed` : null,
      errors > 0 ? `${errors} ${errors === 1 ? 'error' : 'errors'}` : null,
      warnings > 0 ? `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}` : null,
    ]
      .filter(Boolean)
      .join(', ');
  });

  const notWritten = $derived(notWrittenFor(agent, target));
  const kept = $derived(keptAsIs(agent, target));
  const otherTarget = $derived<Target>(target === 'claude' ? 'codex' : 'claude');
  const bodyLines = $derived(
    agent.body === '' ? 0 : agent.body.replace(/\n$/, '').split('\n').length,
  );

  const edit = (next: AgentDocument): void => {
    const group = changedGroup(agent, next);
    agent = next;
    pristine = false;
    startMessage = null;
    record(group);
  };

  const changeTarget = (next: Target): void => {
    agent = switchTarget(agent, next);
    target = next;
    startMessage = null;
    record();
  };

  const restore = (saved: EditorSnapshot): void => {
    agent = saved.agent;
    target = saved.target;
    agentSource = saved.agentSource;
    emptyAllowlist = saved.emptyAllowlist;
    pristine = saved.pristine;
    ({ drafts, draftErrors } = restoredDrafts(
      workbench?.structuredDrafts(saved.agent) ?? {},
      saved.unfinished,
    ));
    choices = [];
    loadMessage = null;
    loadError = null;
  };

  const undoEdit = (): boolean => {
    if (!canUndo(history)) return false;

    history = undo(history);
    restore(history.present);
    startMessage = 'Undid the last change.';

    return true;
  };

  const redoEdit = (): boolean => {
    if (!canRedo(history)) return false;

    history = redo(history);
    restore(history.present);
    startMessage = 'Redid the change.';

    return true;
  };

  // Cmd or Ctrl+Z undoes outside a text field. Inside one, the field's own undo keeps working.
  const onKeydown = (event: KeyboardEvent): void => {
    const action = undoShortcut(event);
    if (!action || !interactive) return;
    if (
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable], .cm-editor')
    ) {
      return;
    }

    event.preventDefault();
    if (action === 'undo') undoEdit();
    else redoEdit();
  };

  const setStructured = (field: FieldDefinition, text: string): void => {
    const id = fieldPath(field.target, field.key);
    drafts[id] = text;
    if (!workbench) return;

    const parsed = workbench.parseStructured(field, text);
    if (parsed.ok) {
      delete draftErrors[id];
      edit(writeValue(agent, field.target, field.key, parsed.value));
    } else {
      draftErrors[id] = parsed.message;
      pristine = false;
      // Text that does not parse is not in the document, so it is recorded as a step of its own.
      record(id);
    }
  };

  const replaceDocument = (next: AgentDocument, source: AgentSource | null): void => {
    agent = next;
    agentSource = source;
    drafts = workbench?.structuredDrafts(next) ?? {};
    draftErrors = {};
    choices = [];
    emptyAllowlist = false;
  };

  const startBlank = (): void => {
    replaceDocument(blankDocument(), null);
    pristine = false;
    startMessage = startingPointMessage('blank', 'agent');
    loadMessage = null;
    loadError = null;
    record();
  };

  const useSample = (): void => {
    replaceDocument(sampleDocument(), null);
    pristine = true;
    startMessage = startingPointMessage('sample', 'agent');
    loadMessage = null;
    loadError = null;
    record();
  };

  const isAgentPath = (path: string): boolean => /\.(md|toml)$/i.test(path);
  const skipFolder = (path: string): boolean => !/(^|\/)(node_modules|\.git)$/.test(path);

  const applyLoaded = (
    module: Workbench,
    loaded: Extract<LoadedAgent, { ok: true }>,
    label: string,
  ): void => {
    agent = loaded.document;
    agentSource = loaded.source;
    drafts = module.structuredDrafts(loaded.document);
    draftErrors = {};
    choices = [];
    emptyAllowlist = false;
    pristine = false;
    target = loaded.target;
    startMessage = null;
    loadMessage = `Loaded ${label} as a ${targetLabels[loaded.target]} agent.`;
    record();
  };

  const loadOne = async (source: SourceFile): Promise<void> => {
    const module = workbench ?? (await workbenchLoading);
    if (!module) throw new Error('The file reader isn’t ready.');

    const loaded = module.readAgentFile(source.path, await readEditorFile(source.file));
    if (!loaded.ok) {
      loadError = `${code(source.path)}: ${loaded.message} Nothing was changed.`;
      return;
    }

    applyLoaded(module, loaded, source.path);
  };

  /** Loads an agent file pasted as text. Resolves true when it loaded, so the box can empty. */
  const loadPasted = async (pasted: string): Promise<boolean> => {
    if (loading) return false;

    loadFrom = 'paste';
    loadError = null;
    loadMessage = null;
    startMessage = null;

    const found = readPastedAgent(pasted);
    if (!found.ok) {
      loadError = found.message;
      return false;
    }

    loading = true;
    try {
      const module = workbench ?? (await workbenchLoading);
      if (!module) throw new Error('The file reader isn’t ready.');

      const loaded = module.readAgentFile(found.path, found.text);
      if (!loaded.ok) {
        loadError = `The pasted text: ${loaded.message} Nothing was changed.`;
        return false;
      }

      // Pasted text has no file name, so the export follows the agent's name.
      applyLoaded(
        module,
        { ...loaded, document: { ...loaded.document, fileName: null } },
        'the pasted text',
      );

      return true;
    } catch {
      loadError = 'That couldn’t be read. Try pasting it again.';

      return false;
    } finally {
      loading = false;
    }
  };

  const loadFiles = async (source: Promise<SourceFile[]>): Promise<void> => {
    if (loading) return;

    loading = true;
    loadFrom = 'drop';
    loadError = null;
    loadMessage = null;
    startMessage = null;

    try {
      const files = (await source).filter((file) => isAgentPath(file.path));

      if (files.length === 0) {
        loadError =
          'That didn’t include an agent file. Claude Code agents are `.md` files, and Codex agents are `.toml` files.';
      } else if (files.length === 1 && files[0]) {
        await loadOne(files[0]);
      } else {
        choices = files;
        loadMessage = `Found ${files.length} agent files. Pick one below.`;
      }
    } catch {
      loadError = 'That couldn’t be read. Try choosing it again.';
    } finally {
      loading = false;
    }
  };

  const pick = async (file: SourceFile): Promise<void> => {
    loading = true;
    loadFrom = 'drop';
    loadError = null;
    try {
      await loadOne(file);
    } catch {
      loadError = `${code(file.path)} couldn’t be read. Try choosing it again.`;
    } finally {
      loading = false;
    }
  };

  /** Builds the file at the moment it's saved, so an edit inside the recheck pause is included. */
  const currentReport = (): AgentReport =>
    workbench ? workbench.buildReport(agent, target, agentSource) : report;

  const download = (): void => {
    const latest = currentReport();
    downloadText(
      latest.fileName,
      latest.text,
      target === 'claude' ? 'text/markdown' : 'application/toml',
    );
  };

  const copy = (): Promise<boolean> => copyText(currentReport().text);

  const fieldId = (field: FieldDefinition): string =>
    `agent-${field.target}-${field.key.replace(/\./g, '-')}`;

  const groupSummary = (fields: readonly FieldDefinition[]): string => {
    const set = fields.filter((field) =>
      hasValue(readValue(agent, field.target, field.key)),
    ).length;
    const issues = fields.flatMap((field) => issuesFor(fieldPath(field.target, field.key)));
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    const warnings = issues.filter((issue) => issue.severity === 'warning').length;

    return [
      set > 0 ? `${set} set` : null,
      errors > 0 ? `${errors} ${errors === 1 ? 'error' : 'errors'}` : null,
      warnings > 0 ? `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}` : null,
    ]
      .filter(Boolean)
      .join(', ');
  };

  const pastePlaceholder = '---\nname: code-reviewer\n---';

  // Nothing is listed, in the panel or under a field, until something has been written.
  const blank = $derived(isBlankAgent(agent));
  const unparsedIssues = $derived(draftIssues(draftErrors));
  const verdictIssues = $derived([
    ...unparsedIssues,
    ...(blank ? [] : report.issues),
    ...(emptyTools ? [emptyTools] : []),
  ]);
  const errorCount = $derived(verdictIssues.filter((issue) => issue.severity === 'error').length);

  const orderedIssues = $derived(orderIssues(verdictIssues));
  const verdict = $derived(
    agentVerdict(report.target, verdictIssues, {
      checking,
      notWritten: report.target === target ? notWritten : [],
      fileName: report.fileName,
      blank,
      unparsed: unparsedIssues.length,
    }),
  );

  const modelHint = $derived(
    target === 'claude'
      ? '`sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit` for the main conversation’s model. A model passed when the agent is spawned overrides it. The Codex file uses this field too.'
      : 'The model Codex runs this agent on, as an OpenAI model ID. The Claude Code file uses this field too.',
  );
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

{#snippet field(definition: FieldDefinition)}
  {@const id = fieldPath(definition.target, definition.key)}
  {#if definition.noEffect}
    <p class="mb-1.5"><NoEffect appliesInstead={definition.appliesInstead} /></p>
  {/if}
  {#if definition.kind === 'skills'}
    <CodexSkillsEditor
      id={fieldId(definition)}
      value={readValue(agent, definition.target, definition.key)}
      onChange={(value) => edit(writeValue(agent, definition.target, definition.key, value))}
      hint={definition.hint}
      issues={issuesFor(id)}
      disabled={!interactive}
    />
  {:else}
    <AgentField
      field={definition}
      id={fieldId(definition)}
      value={readValue(agent, definition.target, definition.key)}
      onChange={(value) => edit(writeValue(agent, definition.target, definition.key, value))}
      issues={issuesFor(id)}
      options={definition.options ? data.options[definition.options] : []}
      suggestions={definition.suggestions ? data.suggestions[definition.suggestions] : []}
      draft={drafts[id] ?? ''}
      onDraft={(text) => setStructured(definition, text)}
      disabled={!interactive || (definition.kind === 'structured' && !workbench)}
    />
  {/if}
{/snippet}

<svelte:window onkeydown={onKeydown} />

<div class="space-y-6 sm:space-y-10">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Agent Editor
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Edit a subagent definition and export it for Claude Code or Codex.
    </p>
  </header>

  <section aria-label="Starting point" class="max-w-3xl space-y-3">
    <StartingPoint
      noun="agent"
      onSample={useSample}
      onBlank={startBlank}
      disabled={!interactive}
      message={startMessage}
    >
      <HistoryButtons
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        onUndo={undoEdit}
        onRedo={redoEdit}
        disabled={!interactive}
      />
    </StartingPoint>
    <p class="text-base text-slate-600 dark:text-slate-300">
      {#if pristine}
        <span data-testid="sample-note">You’re editing the sample code reviewer.</span>
      {/if}
      To work on an agent you already have,
      <a
        href="#load-heading"
        class="text-primary-700 dark:text-primary-300 underline underline-offset-2"
        >load or paste its file</a
      >.
    </p>
  </section>

  <section aria-label="Target" class="max-w-3xl space-y-2">
    <TargetToggle
      value={target}
      onChange={changeTarget}
      name="agent-target"
      disabled={!interactive}
    />
  </section>

  <section aria-label="Agent settings" class="max-w-3xl space-y-6">
    <div class="grid gap-5 sm:grid-cols-2">
      <TextField
        id="agent-name"
        label="Name"
        fieldKey="name"
        value={agent.name}
        onChange={(name) => edit({ ...agent, name })}
        hint={target === 'claude'
          ? 'Up to 256 characters. Avoid a leading hyphen and leave out colons.'
          : 'Required. Use a name that tells Codex what the agent does.'}
        issues={issuesFor('name')}
        placeholder="code-reviewer"
        monospace
        disabled={!interactive}
      />
      <TextField
        id="agent-file-name"
        label="File name"
        value={agent.fileName ?? ''}
        onChange={(fileName) => edit({ ...agent, fileName: fileName === '' ? null : fileName })}
        hint={`Leave it blank to follow the name. Saved with \`${target === 'claude' ? '.md' : '.toml'}\` added.`}
        issues={issuesFor('fileName')}
        placeholder={agent.name || 'code-reviewer'}
        monospace
        disabled={!interactive}
      />
      <div class="sm:col-span-2">
        <TextField
          id="agent-description"
          label="Description"
          fieldKey="description"
          value={agent.description}
          onChange={(description) => edit({ ...agent, description })}
          hint={target === 'claude'
            ? 'Claude Code reads this to decide when to delegate, so treat it as a routing rule: what the agent does, when to use it, and what it isn’t for.'
            : 'Required. What the agent does and when to use it.'}
          issues={issuesFor('description')}
          rows={5}
          disabled={!interactive}
        />
      </div>
      <TextField
        id="agent-model"
        label="Model"
        fieldKey="model"
        value={agent.model}
        onChange={(model) => edit({ ...agent, model })}
        hint={modelHint}
        issues={issuesFor('model')}
        suggestions={target === 'claude'
          ? data.suggestions.claudeModels
          : data.suggestions.codexModels}
        monospace
        disabled={!interactive}
      />
      {#each fieldsFor(target, essentialsGroup) as definition (definition.key)}
        <div class={definition.kind === 'list' ? 'sm:col-span-2' : ''}>
          {@render field(definition)}
        </div>
      {/each}
    </div>

    <VerdictPanel {verdict} label="Checks" testId="verdict" busy={checking}>
      {#if orderedIssues.length > 0}
        <ul data-testid="verdict-issues" class="space-y-1.5 text-sm">
          {#each orderedIssues as issue, index (index)}
            <li
              class="[overflow-wrap:anywhere] {issue.severity === 'error'
                ? 'text-red-800 dark:text-red-300'
                : 'text-amber-900 dark:text-amber-200'}"
            >
              <span class="font-semibold">{issue.severity === 'error' ? 'Error' : 'Warning'}:</span>
              {#if issue.field}<CodeText
                  text={`${code(issue.field.split('.').slice(-1)[0] ?? issue.field)} `}
                />·
              {/if}<CodeText text={issue.message} />
            </li>
          {/each}
        </ul>
      {/if}
    </VerdictPanel>

    <div class="space-y-3">
      {#each fieldGroups.filter((group) => group.target === target) as group (group.id)}
        {@const fields = fieldsFor(target, group.id)}
        {@const summary = group.id === 'claude-tools' ? toolSummary : groupSummary(fields)}
        <details
          open={group.open}
          data-testid="group-{group.id}"
          class="group/agent-section rounded-lg border border-slate-200 dark:border-slate-700"
        >
          <summary
            class="focus-visible:outline-primary-600 flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 dark:text-slate-100 dark:hover:bg-slate-800/60"
          >
            <span class="flex items-center gap-1.5">
              <ChevronRight
                aria-hidden="true"
                class="size-4 flex-none transition-transform group-open/agent-section:rotate-90"
              />
              {group.title}
            </span>
            {#if summary}
              <span class="text-sm font-normal text-slate-500 dark:text-slate-400">{summary}</span>
            {/if}
          </summary>
          <div class="space-y-4 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
            {#if group.note}
              <p class="text-base text-slate-600 dark:text-slate-300">
                <CodeText text={group.note} />
              </p>
            {/if}
            {#if group.id === 'claude-tools'}
              <ToolAccessEditor
                id="agent-claude-tools"
                access={toolAccess}
                onChange={setToolAccess}
                allowedKey="tools"
                blockedKey="disallowedTools"
                checkedMeaning="Checked tools are the ones the agent can use."
                issues={toolIssues}
                agentSuggestions={['Explore', 'Plan', 'general-purpose']}
                disabled={!interactive}
              />
            {/if}
            {#if fields.length > 0}
              <div class="grid gap-5 sm:grid-cols-2">
                {#each fields as definition (definition.key)}
                  <div
                    class={definition.kind === 'structured' ||
                    definition.kind === 'skills' ||
                    definition.kind === 'textarea' ||
                    definition.kind === 'list'
                      ? 'sm:col-span-2'
                      : ''}
                  >
                    {@render field(definition)}
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        </details>
      {/each}
    </div>

    {#if kept.length > 0}
      <p
        data-testid="kept-as-is"
        class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300"
      >
        <span class="font-semibold text-slate-800 dark:text-slate-100">Kept as-is:</span>
        <CodeText
          text={`${kept.map((key) => code(key)).join(', ')}. ${
            target === 'claude'
              ? 'Claude Code ignores these keys, and the export writes them back unchanged.'
              : 'Codex reads any `config.toml` key in an agent file. These aren’t checked here, and the export writes them back unchanged.'
          }`}
        />
      </p>
    {/if}
  </section>

  <details
    open
    data-testid="body-section"
    class="group/agent-section max-w-3xl rounded-lg border border-slate-200 dark:border-slate-700"
  >
    <summary
      class="focus-visible:outline-primary-600 flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 dark:hover:bg-slate-800/60"
    >
      <span class="flex items-center gap-1.5">
        <ChevronRight
          aria-hidden="true"
          class="size-4 flex-none text-slate-500 transition-transform group-open/agent-section:rotate-90"
        />
        <h2
          id="body-heading"
          class="text-base font-semibold text-balance text-slate-900 dark:text-white"
        >
          {target === 'claude' ? 'System prompt' : 'Developer instructions'}
        </h2>
      </span>
      <span class="text-sm text-slate-500 tabular-nums dark:text-slate-400"
        >{bodyLines.toLocaleString('en-US')} {bodyLines === 1 ? 'line' : 'lines'}</span
      >
    </summary>
    <div class="space-y-3 border-t border-slate-200 px-4 py-4 dark:border-slate-700">
      <p id="body-hint" class="text-base text-slate-600 dark:text-slate-300">
        The agent starts with this and the task it’s handed, never your conversation. Say what it
        does and doesn’t do, and the exact shape of its report. Leave out facts that change, such as
        commits, branches, and paths: they belong in the task you hand it each time.
      </p>
      <MarkdownEditor
        bind:value={() => agent.body, (body) => edit({ ...agent, body })}
        labelledBy="body-heading"
        describedBy="body-hint"
        placeholder="You review code changes. You don't fix them."
        rows={18}
      />
      {#if issuesFor('body').length > 0}
        <ul class="space-y-1 text-sm">
          {#each issuesFor('body') as issue, index (index)}
            <li
              class="[overflow-wrap:anywhere] {issue.severity === 'tip'
                ? 'text-slate-600 dark:text-slate-300'
                : 'text-amber-800 dark:text-amber-300'}"
            >
              <span class="font-semibold">{issue.severity === 'tip' ? 'Tip' : 'Warning'}:</span>
              <CodeText text={issue.message} />
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </details>

  <div class="max-w-3xl space-y-2">
    <p class="text-base text-slate-600 dark:text-slate-300">
      <CodeText
        text={target === 'claude'
          ? 'A Markdown file with YAML frontmatter. The body is the system prompt.'
          : 'A TOML file. The body is written as `developer_instructions`.'}
      />
      Switching keeps everything you’ve set for either tool.
    </p>
    {#if notWritten.length > 0}
      <p
        data-testid="not-written"
        class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300"
      >
        <span class="font-semibold text-slate-800 dark:text-slate-100"
          >Not written for {targetLabels[target]}:</span
        >
        <CodeText text={notWritten.map((key) => code(key)).join(', ')} />. They stay here for
        {targetLabels[otherTarget]}.
      </p>
    {/if}
  </div>

  <ExportPanel
    target={report.target}
    fileName={report.fileName}
    text={report.text}
    errors={errorCount}
    disabled={!interactive}
    onDownload={download}
    onCopy={copy}
  />

  <section aria-labelledby="load-heading" class="max-w-3xl space-y-4">
    <div class="space-y-1">
      <h2 id="load-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
        Load an agent
      </h2>
      <p class="text-base text-slate-600 dark:text-slate-300">
        A <code>.md</code> file loads as a Claude Code agent and a <code>.toml</code> file as a Codex
        agent. Drop a whole agents folder to pick one from it.
      </p>
    </div>

    <FileDropZone
      title="Drop an agent file or folder here"
      draggingTitle="Drop to load the agent"
      accept=".md,.toml"
      folders
      fileButtonLabel="Choose a file"
      keepFile={isAgentPath}
      enterFolder={skipFolder}
      captureWindowDrops
      busy={loading}
      progress={loading ? 'Reading…' : null}
      status={loadFrom === 'drop' ? loadMessage : null}
      error={loadFrom === 'drop' ? loadError : null}
      onFiles={loadFiles}
    >
      <ul class="space-y-1">
        <li>
          <span class="font-semibold text-slate-600 dark:text-slate-300">Claude Code:</span>
          <code>.claude/<wbr />agents/</code> in a project, or <code>~/.claude/<wbr />agents/</code>
          for every project.
        </li>
        <li>
          <span class="font-semibold text-slate-600 dark:text-slate-300">Codex:</span>
          <code>.codex/<wbr />agents/</code>.
        </li>
        <li>Both folders are hidden. In the macOS file picker, press ⌘⇧. to show them.</li>
      </ul>
    </FileDropZone>

    {#if workbenchFailed}
      <p role="alert" class="text-base text-red-700 dark:text-red-400">
        The checks couldn’t load. Reload the page to try again.
      </p>
    {/if}

    {#if choices.length > 0}
      <div class="space-y-2">
        <p id="choices-heading" class="text-base font-semibold text-slate-800 dark:text-slate-100">
          Which agent?
        </p>
        <ul aria-labelledby="choices-heading" class="space-y-1">
          {#each choices as choice (choice.path)}
            <li>
              <button
                type="button"
                disabled={loading}
                onclick={() => pick(choice)}
                class="focus-visible:outline-primary-600 min-h-11 w-full cursor-pointer rounded-md border border-slate-500 px-3 py-2 text-left font-mono text-sm [overflow-wrap:anywhere] text-slate-900 hover:bg-slate-100 focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {choice.path}
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    <PasteBox
      id="agent-paste"
      label="Or paste an agent file"
      action="Load pasted text"
      rows={8}
      placeholder={pastePlaceholder}
      onSubmit={loadPasted}
      message={loadFrom === 'paste' ? loadMessage : null}
      error={loadFrom === 'paste' ? loadError : null}
      disabled={!interactive || loading}
    >
      {#snippet help()}
        Paste the whole file, starting with <code>---</code> for Claude Code or with
        <code>name =</code> for Codex. A code fence around it is fine.
      {/snippet}
    </PasteBox>
  </section>

  <section aria-labelledby="notes-heading" class="max-w-3xl space-y-3">
    <h2 id="notes-heading" class="text-xl font-bold text-balance text-slate-900 dark:text-white">
      Notes
    </h2>
    <ul class="list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
      <li>
        For Claude Code, the verdict checks the subagent schema, the naming rules, MCP server items
        Claude Code would drop, hook fields, unknown keys, and anti-patterns such as
        <code>bypassPermissions</code>. For Codex, it checks the agent file schema, plus this page’s
        checks for names, empty fields, skill rules that name nothing, and
        <code class="whitespace-nowrap">danger-full-access</code>.
      </li>
      <li>
        Tips under a field are advice, such as listing tools explicitly. They never change the
        verdict.
      </li>
      <li>
        A loaded <code>.md</code> file keeps its comments and formatting for every field you don’t
        change, and a tool list written as a comma-separated string stays one. A loaded
        <code>.toml</code> file is written back in a fixed key order, and its comments are lost.
      </li>
      <li>
        Codex {codexCheckedVersion} checks <code>mcp_servers</code>, <code>sandbox_mode</code>,
        <code>hooks</code>, and <code>tools</code> in an agent file but drops them when it loads the
        agent. Of
        <code>[skills]</code>, it keeps only what turns skills off. The editor keeps the rest so a
        loaded file writes back unchanged, and marks it as having no effect.
      </li>
    </ul>
  </section>
</div>
