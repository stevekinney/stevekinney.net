<script lang="ts">
  import { onMount, tick } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';
  import { formatTokenCount } from '$lib/experiments/format';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { url } from '$lib/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';

  import { analyze } from './analysis';
  import { buildAnswer } from './answer';
  import type { AuditData } from './audit-data';
  import ClustersTable from './clusters-table.svelte';
  import { experiment } from './experiment';
  import { bodyClasses, buttonClasses, codeClasses, headingClasses } from './field-styles';
  import { createLatestRequest } from './latest-request';
  import { isAbortError, isSessionFile, readSessionFiles } from './read-sessions';
  import type { ReadProgress } from './read-sessions';
  import { defaultRules } from './rules';
  import { readSample, SAMPLE_NOTICE } from './sample';
  import TimelinePanel from './timeline-panel.svelte';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/session-log-auditor` },
  ]);

  // The page opens on the sample, so the answer is there before anything is dropped.
  const sample = readSample();

  let records = $state.raw<AuditData>(sample);
  let busy = $state(false);
  let progress = $state<ReadProgress | null>(null);
  let status = $state<string | null>(null);
  let error = $state<string | null>(null);
  let startingMessage = $state<string | null>(null);
  let mounted = $state(false);
  let controller: AbortController | null = null;

  const isSample = $derived(records === sample);
  const analysis = $derived(analyze(records));
  const answer = $derived(buildAnswer(analysis, isSample));

  const percent = $derived(
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.read / progress.total) * 100))
      : 0,
  );
  const progressText = $derived(
    progress
      ? `Reading file ${formatTokenCount(progress.file)} of ${formatTokenCount(progress.files)}, ${percent}%`
      : null,
  );

  const plural = (count: number, noun: string): string =>
    `${formatTokenCount(count)} ${noun}${count === 1 ? '' : 's'}`;

  // A folder drop can still be walking when a file is chosen, and only the newest one is read.
  const requests = createLatestRequest();

  const readFiles = async (files: SourceFile[]): Promise<void> => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    busy = true;
    error = null;
    status = null;
    startingMessage = null;
    progress = null;

    try {
      if (files.length === 0) {
        error = 'No .jsonl files there. Claude Code’s transcripts end in .jsonl.';

        return;
      }

      const result = await readSessionFiles(files, {
        signal: current.signal,
        onProgress: (next) => (progress = next),
      });

      status = [
        `Read ${plural(result.files.length, 'file')}`,
        plural(result.sessions.length, 'session'),
        result.skippedLines > 0 ? `skipped ${plural(result.skippedLines, 'malformed line')}` : '',
      ]
        .filter(Boolean)
        .join(', ')
        .concat('.');

      if (result.sessions.length === 0) {
        // One line for one failure, and it says the table below is still the earlier read.
        status = null;
        error = `Nothing in ${result.files.length === 1 ? 'that file' : 'those files'} looked like a Claude Code session, so the results below are unchanged.`;
      } else {
        records = result;
      }
    } catch (caught) {
      if (isAbortError(caught)) {
        if (controller === current) status = 'Cancelled. Nothing new was loaded.';
      } else {
        error = `Couldn’t read those files: ${caught instanceof Error ? caught.message : String(caught)}`;
      }
    } finally {
      if (controller === current) {
        busy = false;
        controller = null;
      }
    }
  };

  const followFiles = (files: Promise<SourceFile[]>): Promise<void> =>
    requests.follow(files, readFiles, () => {
      error = 'Couldn’t open what was dropped. Try choosing the files instead.';
    });

  const handleFiles = (files: Promise<SourceFile[]>): void => {
    void followFiles(files);
  };

  const cancelRead = (): void => controller?.abort();

  const showSample = (): void => {
    requests.start();
    controller?.abort();
    records = sample;
    status = null;
    error = null;
    // Clear first so a second press changes the live region's text and is announced again.
    startingMessage = null;
    void tick().then(() => {
      startingMessage = startingPointMessage('sample', 'audit');
    });
  };

  onMount(() => {
    mounted = true;

    return () => controller?.abort();
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('session-log-auditor', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        records: () => records,
        isSample: () => isSample,
        busy: () => busy,
        status: () => status,
        error: () => error,
        loadFiles: (files) => followFiles(Promise.resolve(files)),
        showSample,
        cancelRead: () => {
          const running = controller !== null;
          cancelRead();

          return running;
        },
        settled: tick,
      });
    }),
  );
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<div class="space-y-12">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Is it the model, or your machine?
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      When an agent session goes badly, it’s tempting to blame the model. Often it’s the floor: a
      missing command, a shell option, a type definition that isn’t installed. A smarter model won’t
      fix any of those. This page reads your session transcripts and finds the failures that keep
      coming back.
    </p>
  </header>

  <!-- The answer comes first, in a section of its own, so the controls that load other sessions
       sit a full section below it and not 20 pixels under the panel. -->
  <section aria-label="Your audit" class="max-w-3xl">
    <div class="space-y-3" data-testid="answer">
      {#if isSample}
        <!-- One line, above the answer it qualifies, so nobody reads the example as their own. -->
        <p class={bodyClasses}>
          <strong class="font-semibold text-slate-900 dark:text-white" data-testid="sample-label"
            >Sample data</strong
          >: <span data-testid="sample-notice">{SAMPLE_NOTICE}</span>
        </p>
      {/if}
      <VerdictPanel verdict={answer} label="Answer" {busy} />
    </div>
  </section>

  <section aria-labelledby="load-heading" class="max-w-3xl space-y-4">
    <h2 id="load-heading" class={headingClasses}>Audit your own sessions</h2>

    <StartingPoint
      noun="audit"
      onSample={showSample}
      disabled={!mounted}
      message={startingMessage}
    />

    <FileDropZone
      title="Drop your session transcripts or whole folders here"
      draggingTitle="Drop to read these sessions"
      accept=".jsonl"
      folders
      captureWindowDrops
      keepFile={isSessionFile}
      fileButtonLabel="Choose files"
      folderButtonLabel="Choose a folder"
      {busy}
      progress={progressText}
      {status}
      {error}
      onFiles={handleFiles}
    >
      Claude Code keeps one <code class={codeClasses}>.jsonl</code> file per session in
      <code class="{codeClasses} [overflow-wrap:anywhere]">~/.claude/projects/</code>. Drop that
      folder, or one project inside it. Subagent transcripts in a
      <code class={codeClasses}>subagents</code> folder count toward the session they sit beside.
    </FileDropZone>

    {#if busy}
      <div class="flex flex-wrap items-center gap-3" data-testid="read-progress">
        <progress
          max="100"
          value={percent}
          aria-label="Reading transcripts"
          class="accent-primary-600 h-2 min-w-0 flex-1"
        ></progress>
        <button type="button" class={buttonClasses} onclick={cancelRead}> Cancel </button>
      </div>
    {/if}
  </section>

  <section aria-labelledby="clusters-heading" class="space-y-4">
    <h2 id="clusters-heading" class={headingClasses}>The failures that keep coming back</h2>
    <ClustersTable clusters={analysis.clusters} />
  </section>

  <section aria-labelledby="timeline-heading" class="space-y-4">
    <div class="space-y-1">
      <h2 id="timeline-heading" class={headingClasses}>Failures per day</h2>
      <p class={bodyClasses}>Stacked by category, so a fix shows up as a cliff.</p>
    </div>
    <TimelinePanel timeline={analysis.timeline} categories={analysis.categories} />
  </section>

  <section aria-labelledby="notes-heading" class="max-w-3xl space-y-4">
    <h2 id="notes-heading" class={headingClasses}>Reading the result</h2>
    <div class="space-y-3 {bodyClasses}">
      <p>
        Failures are grouped by tool and by the line that names the error, with numbers, paths, and
        names swapped for placeholders, so the same failure in different sessions lands in one row.
        Rows are ranked by sessions affected, not occurrences: one session retrying a dead database
        200 times is one bad session, while a missing command that hits a session a day is a habit.
      </p>
      <p>
        <strong>Floor</strong> means your environment: fix it once, in the repository or the
        machine, and it stops for every model. <strong>Harness</strong> means the tool call was
        refused before anything ran. <strong>Task</strong> is everything the rules don’t match, such
        as a failing test, which is the work itself and the model’s to fix.
        <strong>Floor or task</strong> could be either; the examples usually tell you which.
      </p>
      <p>
        When you fix something on the floor, its color should drop out of the chart on the day you
        fixed it and stay gone. If it comes back, the fix didn’t stick.
      </p>
    </div>

    <h3 class="font-semibold text-slate-900 dark:text-white">The rules</h3>
    <p class={bodyClasses}>
      Each cluster gets the first category whose text appears in its error, ignoring case. Anything
      no rule matches is the task.
    </p>
    <ul class="space-y-2 text-sm text-slate-700 dark:text-slate-200" data-testid="rules-list">
      {#each defaultRules as rule (rule.id)}
        <li>
          <strong>{rule.category}</strong>:
          {#each rule.pattern.split('|') as pattern, index (pattern)}{index > 0 ? ', ' : ''}<code
              class={codeClasses}>{pattern.trim()}</code
            >{/each}. {#each rule.why.split('`') as part, index (index)}{#if index % 2 === 1}<code
                class={codeClasses}>{part}</code
              >{:else}{part}{/if}{/each}
        </li>
      {/each}
    </ul>
  </section>
</div>
