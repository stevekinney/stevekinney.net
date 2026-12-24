<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';

  import Button from '$lib/components/button';
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import CodeEditor from '$lib/experiments/code-editor.svelte';
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';
  import LazySection from '$lib/experiments/lazy-section.svelte';
  import { closeSentence } from '$lib/experiments/sentence';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';

  import ChecksVerdict from './checks-verdict.svelte';
  import { defaultCodexExportOptions } from './codex-export-options';
  import type { CodexExportOptions } from './codex-export-options';
  import { experiment } from './experiment';
  import WorkflowDiagram from './workflow-diagram.svelte';
  import { blankWorkflow, stripByteOrderMark, stripCodeFence } from './workflow-input';
  import { maximumScriptBytes } from './workflow-model';
  import type { ParseError, WorkflowCheck, WorkflowDiagram as Diagram } from './workflow-model';
  import WorkflowSummary from './workflow-summary.svelte';

  type Analyzer = typeof import('./analyze-workflow');
  type Checker = typeof import('./workflow-checks');

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/workflow-visualizer` },
  ]);

  let script = $state(untrack(() => data.sample.source));
  // The last version that parsed. A parse error leaves it on screen, marked stale.
  let diagram = $state.raw<Diagram>(untrack(() => data.sample.analysis));
  let parseError = $state.raw<ParseError | null>(null);
  let checks = $state.raw<readonly WorkflowCheck[]>(untrack(() => data.sample.checks));
  // The script the diagram and checks describe, so the page can say it's catching up.
  let analyzedScript = $state(untrack(() => data.sample.source));

  let mounted = $state(false);
  let tools = $state.raw<{ analyzer: Analyzer; checker: Checker } | null>(null);
  let toolsFailed = $state(false);

  let editor = $state<ReturnType<typeof CodeEditor>>();
  let startingPoint = $state<ReturnType<typeof StartingPoint>>();
  let selectedLine = $state<number | null>(null);

  let loading = $state(false);
  // The last thing a load or a starting-point choice did. A file's message sits with the drop
  // zone and a starting-point message sits with its buttons, so each is said once.
  let message = $state.raw<{ where: 'file' | 'start'; text: string } | null>(null);
  const loadMessage = $derived(message?.text ?? null);
  const fileMessage = $derived(message?.where === 'file' ? message.text : null);
  const startMessage = $derived(message?.where === 'start' ? message.text : null);
  let loadError = $state<string | null>(null);
  // The script a load replaced, so a stray drop or click can be undone.
  let replacedScript = $state<string | null>(null);
  let choices = $state.raw<SourceFile[]>([]);
  // What the converter below is set to. The page holds it so an agent's tools can change it too.
  let exportOptions = $state.raw<CodexExportOptions>(defaultCodexExportOptions);
  let loadedTools: Promise<unknown> = Promise.resolve();

  onMount(() => {
    mounted = true;
    // The parser and the checks are too big to load up front, so they arrive after the page is interactive.
    loadedTools = Promise.all([import('./analyze-workflow'), import('./workflow-checks')])
      .then(([analyzer, checker]) => {
        tools = { analyzer, checker };
      })
      .catch(() => {
        toolsFailed = true;
      });
  });

  const analyze = (current: string, loaded: { analyzer: Analyzer; checker: Checker }): void => {
    const result = loaded.analyzer.analyzeWorkflow(current);
    if (result.ok) {
      diagram = result;
      parseError = null;
    } else {
      parseError = result.error;
    }
    checks = loaded.checker.checkWorkflow(current);
    analyzedScript = current;
  };

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('workflow-visualizer', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        sampleSource: data.sample.source,
        openAiModels: data.openAiModels,
        script: () => script,
        diagram: () => diagram,
        parseError: () => parseError,
        checks: () => checks,
        checking: () => checking,
        selectedLine: () => selectedLine,
        loadMessage: () => loadMessage,
        loadError: () => loadError,
        choices: () => choices.map((choice) => choice.path),
        canUndo: () => replacedScript !== null,
        exportOptions: () => exportOptions,
        setScript: (text) => {
          script = text;
        },
        loadFiles: (files) => loadFiles(Promise.resolve(files)),
        choose: chooseByPath,
        useSample,
        startBlank,
        removeCodeFence,
        undoLoad,
        reveal,
        setExportOptions: (next) => {
          exportOptions = next;
        },
        catchUp,
        settled: tick,
      });
    }),
  );

  // Redraws after a short pause in typing.
  $effect(() => {
    const current = script;
    const loaded = tools;
    if (!loaded || current === analyzedScript) return;

    const timer = setTimeout(() => analyze(current, loaded), 200);

    return () => clearTimeout(timer);
  });

  const checking = $derived(script !== analyzedScript);
  const stale = $derived(parseError !== null);

  const reveal = (line: number): void => {
    selectedLine = line;
    editor?.revealLine(line);
  };

  const formatSize = (bytes: number): string =>
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.ceil(bytes / 1024).toLocaleString('en-US')} KB`;

  const isScript = (path: string): boolean => /\.m?js$/i.test(path);
  const skipFolder = (path: string): boolean => !/(^|\/)(node_modules|\.git)$/.test(path);

  const loadOne = async (source: SourceFile): Promise<void> => {
    if (source.file.size > maximumScriptBytes) {
      loadError = `\`${source.path}\` is ${formatSize(source.file.size)}. Choose a workflow script of 512 KB or less.`;
      return;
    }

    const text = stripByteOrderMark(await source.file.text());
    if (text !== script) replacedScript = script;
    script = text;
    selectedLine = null;
    choices = [];
    message = { where: 'file', text: `Loaded ${source.path}.` };
  };

  const loadFiles = async (source: Promise<SourceFile[]>): Promise<void> => {
    if (loading) return;

    loading = true;
    loadError = null;
    message = null;

    try {
      const scripts = (await source).filter((file) => isScript(file.path));
      // A dropped project or `.claude` folder holds other scripts too; prefer the workflows.
      const workflows = scripts.filter((file) => /(^|\/)workflows\//.test(file.path));
      const files = workflows.length > 0 ? workflows : scripts;

      if (files.length === 0) {
        loadError =
          'That didn’t include a workflow script. Workflows are `.js` files, usually in `.claude/workflows/`. You can also paste the script into the editor.';
      } else if (files.length === 1 && files[0]) {
        await loadOne(files[0]);
      } else {
        choices = files;
        message = {
          where: 'file',
          text: `Found ${files.length} workflow scripts. Pick one below.`,
        };
      }
    } catch {
      loadError = 'That couldn’t be read. Try choosing it again.';
    } finally {
      loading = false;
    }
  };

  const pick = async (file: SourceFile): Promise<void> => {
    loading = true;
    loadError = null;
    try {
      await loadOne(file);
    } catch {
      loadError = `\`${file.path}\` couldn’t be read. Try choosing it again.`;
    } finally {
      loading = false;
    }
  };

  const undoLoad = (): void => {
    if (replacedScript === null) return;
    script = replacedScript;
    replacedScript = null;
    selectedLine = null;
    choices = [];
    loadError = null;
    message = { where: 'start', text: 'Restored your previous script.' };
  };

  // The button that runs this leaves the page with it, so focus goes to the controls it was among.
  // An agent's `undoLoad` leaves the reader's focus where it was.
  const undoLoadFromButton = (): void => {
    undoLoad();
    startingPoint?.focus();
  };

  const chooseByPath = async (path: string): Promise<void> => {
    const choice = choices.find((candidate) => candidate.path === path);
    if (choice) await pick(choice);
  };

  // An agent's edit doesn't wait out the pause a visitor's typing gets.
  const catchUp = async (): Promise<void> => {
    await loadedTools;
    await tick();
    if (tools && script !== analyzedScript) analyze(script, tools);
    await tick();
  };

  // Replaces the script, keeping the old one for "Undo the last load".
  const replaceScript = (text: string, next: string): void => {
    if (text !== script) replacedScript = script;
    script = text;
    selectedLine = null;
    choices = [];
    loadError = null;
    message = { where: 'start', text: next };
  };

  const useSample = (): void =>
    replaceScript(data.sample.source, startingPointMessage('sample', 'workflow'));

  const startBlank = (): void =>
    replaceScript(blankWorkflow, startingPointMessage('blank', 'workflow'));

  // The fence is only offered while the script is exactly one fenced block.
  const unfenced = $derived(parseError === null ? null : stripCodeFence(script));

  const removeCodeFence = (): boolean => {
    const text = stripCodeFence(script);
    if (text === null) return false;

    replaceScript(text, 'Removed the code fence around the script.');

    return true;
  };
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title="Workflow Visualizer" />

<div class="space-y-6 pt-6 min-[900px]:pt-11 sm:space-y-10">
  <header class="space-y-3">
    <p class="introduction">
      Inspect the agents, fan-outs, and phases visible in a Claude Code workflow. Edit the script to
      update the diagram or export it for Codex.
    </p>
    <p class="text-base text-slate-600 dark:text-slate-300">
      Paste your script over the sample workflow or
      <a href="#load-heading" class="text-primary-700 dark:text-primary-300 underline"
        >load a file</a
      >.
    </p>
    <StartingPoint
      bind:this={startingPoint}
      noun="workflow"
      onSample={useSample}
      onBlank={startBlank}
      disabled={!mounted}
      message={startMessage}
    >
      {#if replacedScript !== null}
        <Button variant="secondary" disabled={!mounted} onclick={undoLoadFromButton}>
          Undo the last load
        </Button>
      {/if}
    </StartingPoint>
  </header>

  <div class="grid gap-8 lg:grid-cols-2 lg:items-start">
    <section aria-labelledby="script-heading" class="script min-w-0 space-y-3">
      <div class="space-y-1">
        <h2 id="script-heading" class="title text-(length:--title-plate)">Script</h2>
        <p id="script-hint" class="text-base text-slate-600 dark:text-slate-300">
          A workflow starts with <code>export const meta = {'{…}'}</code>, then calls
          <code>agent()</code>, <code>parallel()</code>, <code>pipeline()</code>, and
          <code>phase()</code> with top-level <code>await</code>.
        </p>
      </div>
      <div class="script-editor">
        <CodeEditor
          bind:this={editor}
          bind:value={script}
          language="javascript"
          labelledBy="script-heading"
          describedBy="script-hint"
          rows={18}
        />
      </div>
      <!-- Typing through a half-written script is normal, so the error is announced politely. It
           is plain text under the editor, like every other error on these pages. -->
      <div role="status" class="space-y-2">
        {#if parseError}
          <p
            data-testid="parse-error"
            class="text-base [overflow-wrap:anywhere] text-red-700 dark:text-red-400"
          >
            <span class="font-semibold">
              {parseError.line === null ? 'The script doesn’t parse:' : `Line ${parseError.line}:`}
            </span>
            {closeSentence(parseError.message)}
          </p>
          {#if unfenced !== null}
            <Button variant="secondary" disabled={!mounted} onclick={removeCodeFence}>
              Remove the code fence
            </Button>
          {/if}
        {/if}
      </div>
    </section>

    <!-- The checks sit beside the script, so what they say about an edit is in view with it.
         The margin takes back the verdict's own top padding, which lines its headline up with
         the script's heading. -->
    <div class="min-w-0 space-y-6 lg:-mt-3.5">
      <ChecksVerdict {checks} {checking} hasSteps={diagram.steps.length > 0} onReveal={reveal} />

      <section aria-labelledby="diagram-heading" class="min-w-0 space-y-4">
        <div class="space-y-1">
          <h2 id="diagram-heading" class="title text-(length:--title-plate)">Diagram</h2>
          <!-- The diagram stays at full strength while it's out of date, so this band says so. -->
          <div role="status">
            {#if parseError}
              <p data-testid="stale-notice" class="stale">
                This is the last version that worked.
                {#if parseError.line === null}
                  Fix the script to update it.
                {:else}
                  {@const { line } = parseError}
                  Fix <button type="button" onclick={() => reveal(line)}>line {line}</button> to update
                  it.
                {/if}
              </p>
            {/if}
          </div>
        </div>

        <WorkflowSummary summary={diagram.summary} />

        {#if toolsFailed}
          <p role="alert" class="text-base text-red-700 dark:text-red-400">
            The diagram can’t follow your edits because part of the page didn’t load. Reload the
            page to try again.
          </p>
        {/if}

        <div data-testid="diagram" data-stale={stale ? 'true' : 'false'}>
          <WorkflowDiagram {diagram} {selectedLine} onReveal={reveal} />
        </div>
      </section>
    </div>
  </div>

  <section aria-labelledby="codex-export-heading" class="max-w-3xl min-w-0 space-y-6">
    <div class="space-y-1">
      <h2 id="codex-export-heading" class="title text-(length:--title-plate)">Run it on Codex</h2>
      <p class="text-base text-slate-600 dark:text-slate-300">
        Export a JavaScript file that runs the workflow with <code>@openai/codex-sdk</code>. Its
        header explains how to install the dependencies and pass workflow arguments as JSON. The SDK
        uses your local
        <a
          href="https://learn.chatgpt.com/docs/auth"
          class="text-primary-700 dark:text-primary-300 underline">Codex CLI sign-in</a
        >.
      </p>
    </div>
    <!-- The panel is below the fold and keeps the page's own chunk under budget, so it loads after mount. -->
    <LazySection
      load={() => import('./codex-export-panel.svelte')}
      props={{
        source: script,
        disabled: !mounted,
        openAiModels: data.openAiModels,
        options: exportOptions,
        onOptionsChange: (next: CodexExportOptions) => {
          exportOptions = next;
        },
        onRevealLine: reveal,
      }}
      name="the converter"
    />
  </section>

  <section aria-labelledby="load-heading" class="max-w-3xl space-y-4">
    <div class="space-y-1">
      <h2 id="load-heading" class="title text-(length:--title-plate)">Load a workflow</h2>
      <p class="text-base text-slate-600 dark:text-slate-300">
        Load a script or choose one from a workflows folder. For an unsaved script, select
        <strong>View raw script</strong> in the
        <a
          href="https://code.claude.com/docs/en/workflows#approve-the-plan-before-it-runs"
          class="text-primary-700 dark:text-primary-300 underline">Claude Code approval prompt</a
        >
        or press <kbd>Ctrl+G</kbd> to open it in your editor. Copy the script and paste it into the editor
        above.
      </p>
    </div>

    <FileDropZone
      title="Drop a workflow script or folder here"
      draggingTitle="Drop to load the workflow"
      accept=".js,.mjs"
      folders
      fileButtonLabel="Choose a file"
      keepFile={isScript}
      enterFolder={skipFolder}
      captureWindowDrops
      busy={loading}
      progress={loading ? 'Reading…' : null}
      status={fileMessage}
      error={loadError}
      onFiles={loadFiles}
    >
      <ul class="space-y-1">
        <li>
          <span class="font-semibold text-slate-600 dark:text-slate-300">One project:</span>
          <code>.claude/<wbr />workflows/</code>
        </li>
        <li>
          <span class="font-semibold text-slate-600 dark:text-slate-300">Every project:</span>
          <code>~/.claude/<wbr />workflows/</code>
        </li>
        <li>
          <span class="font-semibold text-slate-600 dark:text-slate-300">A plugin:</span>
          its <code>workflows/</code> folder.
        </li>
        <li>
          These folders are hidden. In the macOS file picker, press ⌘⇧. to show them. In a Linux
          file picker, press Ctrl+H.
        </li>
      </ul>
    </FileDropZone>

    {#if choices.length > 0}
      <div class="space-y-2">
        <p id="choices-heading" class="text-base font-semibold text-slate-800 dark:text-slate-100">
          Which workflow?
        </p>
        <ul aria-labelledby="choices-heading" class="space-y-1">
          {#each choices as choice (choice.path)}
            <li>
              <Button
                variant="secondary"
                full
                disabled={loading}
                onclick={() => pick(choice)}
                class="min-h-11 justify-start text-left font-mono [overflow-wrap:anywhere]"
              >
                {choice.path}
              </Button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  </section>

  <section aria-labelledby="notes-heading" class="max-w-3xl space-y-3">
    <h2 id="notes-heading" class="title text-(length:--title-plate)">Notes</h2>
    <ul class="list-disc space-y-2 pl-5 text-base text-slate-600 dark:text-slate-300">
      <li>
        The diagram reads the script without running it. How many items a fan-out gets, which way a
        branch goes, and any option computed at run time show as the code that decides them.
      </li>
      <li>
        A helper function that calls <code>agent()</code> is drawn wherever it’s called. One that calls
        itself is drawn once. Plain code with no agents in it folds into a quiet “Code” row.
      </li>
      <li>
        The counts are by call site, so an <code>agent()</code> inside a helper called twice counts
        once. A <code>label</code> built from a template, such as <code>`Review ${'{file}'}`</code>,
        isn’t counted as an unreadable option.
      </li>
      <li>
        The checks flag common problems, including a <code>meta</code> block that isn’t a plain
        literal or isn’t first, <code>Date.now()</code>, <code>Math.random()</code>,
        <code>new Date()</code>, and <code>import()</code>, and <code>agent()</code> options it
        doesn’t accept. They also flag
        <code>phase()</code> titles that don’t match <code>meta.phases</code>, and a fan-out’s
        results passed through <code>.filter(Boolean)</code>, which hides the items that failed.
      </li>
    </ul>
  </section>
</div>

<style>
  .stale {
    padding: 10px 14px;
    margin-top: 12px;
    color: var(--paper);
    background: var(--ink);
  }

  .stale button {
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .script-editor :global(.cm-editor),
  .script-editor :global(textarea) {
    max-height: min(55svh, 36rem);
  }

  .script-editor :global(.cm-scroller) {
    overflow-y: auto;
  }

  /*
   * Beside the diagram, the script stays put while the diagram scrolls past it. The section is as
   * tall as the window at most, and the editor gives up height to whatever else is in it, so the
   * heading, the editor's last line and a parse error are all on screen together.
   */
  @media (min-width: 1024px) {
    .script {
      position: sticky;
      top: 28px;
      display: flex;
      flex-direction: column;
      max-height: calc(100svh - 56px);
    }

    .script-editor,
    .script-editor :global(.code-editor),
    .script-editor :global(.code-editor > div:not(.hidden)) {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    .script-editor :global(.cm-editor),
    .script-editor :global(textarea) {
      min-height: 0;
      max-height: none;
    }
  }
</style>
