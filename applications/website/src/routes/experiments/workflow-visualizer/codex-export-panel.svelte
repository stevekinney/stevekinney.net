<script lang="ts">
  import { onMount } from 'svelte';

  import { copyText } from '$lib/experiments/copy-text';
  import { downloadText } from '$lib/experiments/download-text';
  import ExportBlock from '$lib/experiments/export-block.svelte';
  import { closeSentence } from '$lib/experiments/sentence';

  import {
    codexSandboxModes,
    inheritedModelKey,
    noteSegments,
    type CodexExportOptions,
    type CodexSandboxMode,
    type CompatibilityNote,
  } from './codex-export-options';
  import type { CodexExportResult, WorkflowModelUse } from './codex-export';

  type Props = {
    source: string;
    /** The models and sandbox the page holds, so an agent's tools and the controls agree. */
    options: CodexExportOptions;
    onOptionsChange: (options: CodexExportOptions) => void;
    disabled?: boolean;
    /** OpenAI model ids to suggest for each Claude model. */
    openAiModels: readonly string[];
    /** Show a line of the script, from a compatibility note. */
    onRevealLine?: (line: number) => void;
  };

  const {
    source,
    options,
    onOptionsChange,
    disabled = false,
    openAiModels,
    onRevealLine,
  }: Props = $props();

  type Exporter = typeof import('./codex-export');
  type ModelRow = { key: string; label: string; calls: number };

  let exporter = $state.raw<Exporter | null>(null);
  let loadFailed = $state(false);
  let result = $state.raw<CodexExportResult | null>(null);
  let rows = $state.raw<ModelRow[]>([]);

  const ready = $derived(exporter !== null && !disabled);
  const file = $derived(result?.ok ? result : null);
  const warnings = $derived(file ? file.notes.filter((note) => note.severity === 'warning') : []);
  const information = $derived(file ? file.notes.filter((note) => note.severity === 'info') : []);

  const sandboxHints: Record<CodexSandboxMode, string> = {
    'read-only': 'Agents can read files and run commands, but can’t change anything.',
    'workspace-write':
      'Agents can edit files in the working directory. This is what most workflows need; `codex exec` alone defaults to `read-only`.',
    'danger-full-access': 'No sandbox: agents can change anything on the machine.',
  };

  onMount(() => {
    import('./codex-export')
      .then((module) => {
        exporter = module;
      })
      .catch(() => {
        loadFailed = true;
      });
  });

  const toRows = (models: readonly WorkflowModelUse[], inheritedCalls: number): ModelRow[] => [
    ...models.map((use) => ({ key: use.name, label: use.name, calls: use.calls })),
    ...(inheritedCalls > 0 ? [{ key: inheritedModelKey, label: '', calls: inheritedCalls }] : []),
  ];

  // Generate right away when the converter arrives, then wait for a pause in typing.
  let firstRun = true;
  $effect(() => {
    const module = exporter;
    const script = source;
    const current = {
      models: { ...options.models },
      sandboxMode: options.sandboxMode,
      networkAccessEnabled: options.networkAccessEnabled,
    };
    if (!module) return;

    const timer = setTimeout(
      () => {
        firstRun = false;
        result = module.generateCodexWorkflow(script, current);
        const models = module.listClaudeModels(script);
        if (models.ok) rows = toRows(models.models, models.inherited.calls);
      },
      firstRun ? 0 : 250,
    );
    return () => clearTimeout(timer);
  });

  const setModel = (key: string, value: string): void => {
    onOptionsChange({ ...options, models: { ...options.models, [key]: value } });
  };

  const setSandboxMode = (value: string): void => {
    const mode = codexSandboxModes.find((candidate) => candidate === value);
    if (mode) onOptionsChange({ ...options, sandboxMode: mode });
  };

  const download = (): void => {
    if (file) downloadText(file.fileName, file.text, 'text/javascript');
  };
</script>

{#snippet message(text: string)}
  {#each noteSegments(text) as segment, index (index)}{#if segment.code}<code
        class="[overflow-wrap:anywhere]">{segment.text}</code
      >{:else}{segment.text}{/if}{/each}
{/snippet}

{#snippet noteList(notes: readonly CompatibilityNote[])}
  <ul class="space-y-2">
    {#each notes as note, index (index)}
      <li class="text-sm [overflow-wrap:anywhere] text-slate-700 dark:text-slate-200">
        <span class="font-semibold text-slate-900 dark:text-white">{note.feature}.</span>
        {@render message(note.message)}
        {#if note.line !== undefined}
          {#if onRevealLine}
            <button
              type="button"
              class="text-primary-700 dark:text-primary-300 focus-visible:outline-primary-600 rounded-sm whitespace-nowrap underline underline-offset-2 focus-visible:outline-2 disabled:opacity-60"
              disabled={!ready}
              aria-label="Show line {note.line} of the script"
              onclick={() => onRevealLine?.(note.line ?? 1)}
            >
              Line {note.line}
            </button>
          {:else}
            <span class="whitespace-nowrap text-slate-500 dark:text-slate-400">
              (line {note.line})
            </span>
          {/if}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<!-- The page renders the section and its heading, so they're in the HTML before this loads. -->
<div class="min-w-0 space-y-6">
  {#if loadFailed}
    <p role="alert" class="text-base text-red-700 dark:text-red-400">
      Couldn’t load the converter. Reload the page to try again.
    </p>
  {:else if !exporter}
    <p class="text-base text-slate-600 dark:text-slate-300">Loading the converter…</p>
  {/if}

  <div class="grid min-w-0 gap-6 lg:grid-cols-2">
    <fieldset class="min-w-0 space-y-3">
      <legend class="text-base font-semibold text-slate-900 dark:text-white">Models</legend>
      <p id="codex-models-hint" class="text-base text-slate-600 dark:text-slate-300">
        Pick the Codex model for each Claude model the script names. Leave one blank to use Codex’s
        default model from your local Codex configuration, if you set one.
      </p>
      {#if rows.length > 0}
        <table class="w-full table-fixed text-sm">
          <thead>
            <tr class="text-left text-slate-600 dark:text-slate-300">
              <th scope="col" class="w-2/5 pr-3 pb-2 font-semibold">Claude model</th>
              <th scope="col" class="pb-2 font-semibold">Codex model</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row, index (row.key)}
              <tr class="border-t border-slate-200 dark:border-slate-700">
                <th scope="row" class="py-2 pr-3 text-left align-middle font-normal">
                  <label
                    for="codex-model-{index}"
                    class="block [overflow-wrap:anywhere] text-slate-800 dark:text-slate-100"
                  >
                    {#if row.label === ''}
                      No <code>model</code> set (<code>{inheritedModelKey}</code>)
                    {:else}
                      <code>{row.label}</code>
                    {/if}
                    <span class="block text-xs text-slate-500 dark:text-slate-400">
                      {row.calls === 1 ? '1 call' : `${row.calls} calls`}
                    </span>
                  </label>
                </th>
                <td class="py-2 align-middle">
                  <input
                    id="codex-model-{index}"
                    type="text"
                    value={options.models[row.key] ?? ''}
                    placeholder="Codex’s default"
                    list="codex-model-suggestions"
                    autocomplete="off"
                    spellcheck="false"
                    disabled={!ready}
                    aria-describedby="codex-models-hint"
                    oninput={(event) => setModel(row.key, event.currentTarget.value)}
                    class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus-visible:ring-2 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        <datalist id="codex-model-suggestions">
          {#each openAiModels as model (model)}
            <option value={model}></option>
          {/each}
        </datalist>
      {:else if exporter}
        <p class="text-base text-slate-600 dark:text-slate-300">
          The script doesn’t call <code>agent()</code> yet.
        </p>
      {/if}
    </fieldset>

    <fieldset class="min-w-0 space-y-4">
      <legend class="text-base font-semibold text-slate-900 dark:text-white">Sandbox</legend>
      <div class="space-y-1">
        <label
          for="codex-sandbox-mode"
          class="block text-sm font-semibold text-slate-800 dark:text-slate-100"
        >
          What agents may change
        </label>
        <select
          id="codex-sandbox-mode"
          value={options.sandboxMode}
          onchange={(event) => setSandboxMode(event.currentTarget.value)}
          disabled={!ready}
          aria-describedby="codex-sandbox-hint"
          class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus-visible:ring-2 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
        >
          {#each codexSandboxModes as mode (mode)}
            <option value={mode}>{mode}</option>
          {/each}
        </select>
        <p id="codex-sandbox-hint" class="text-base text-slate-600 dark:text-slate-300">
          {@render message(sandboxHints[options.sandboxMode])}
        </p>
      </div>
      <div class="flex items-start gap-2">
        <input
          id="codex-network-access"
          type="checkbox"
          checked={options.networkAccessEnabled}
          onchange={(event) =>
            onOptionsChange({ ...options, networkAccessEnabled: event.currentTarget.checked })}
          disabled={!ready || options.sandboxMode !== 'workspace-write'}
          aria-describedby="codex-network-hint"
          class="accent-primary-600 mt-0.5 size-4 flex-none"
        />
        <div class="min-w-0 space-y-1">
          <label
            for="codex-network-access"
            class="block text-sm font-semibold text-slate-800 dark:text-slate-100"
          >
            Let agents’ commands reach the network
          </label>
          <p id="codex-network-hint" class="text-base text-slate-600 dark:text-slate-300">
            Sets <code>networkAccessEnabled</code>, which only applies in the
            <code>workspace-write</code> sandbox. Agents never stop to ask for approval:
            <code>approvalPolicy</code> is <code>'never'</code>.
          </p>
        </div>
      </div>
    </fieldset>
  </div>

  {#if result && !result.ok}
    <p
      class="text-base [overflow-wrap:anywhere] text-red-700 dark:text-red-400"
      aria-live="polite"
      data-testid="codex-export-error"
    >
      Can’t convert this script: {closeSentence(result.error)}
    </p>
  {/if}

  {#if file}
    <div class="grid min-w-0 gap-6 lg:grid-cols-2" data-testid="codex-export-notes">
      {#if warnings.length > 0}
        <div class="min-w-0 space-y-2">
          <h3 class="text-base font-semibold text-slate-900 dark:text-white">
            Works differently ({warnings.length})
          </h3>
          {@render noteList(warnings)}
        </div>
      {/if}
      <div class="min-w-0 space-y-2">
        <h3 class="text-base font-semibold text-slate-900 dark:text-white">
          Good to know ({information.length})
        </h3>
        {@render noteList(information)}
      </div>
    </div>
  {/if}

  <ExportBlock
    fileName={file?.fileName ?? 'the Codex script'}
    text={file?.text ?? null}
    disabled={!ready || !file}
    previewTestId="codex-export-preview"
    onDownload={download}
    onCopy={() => (file ? copyText(file.text) : Promise.resolve(false))}
  />
</div>
