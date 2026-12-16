<script lang="ts">
  import SessionSummaryHeading from '$lib/experiments/session-summary-heading.svelte';
  import { onMount, tick } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import type { SourceFile } from '$lib/experiments/dropped-files';
  import FileDropZone from '$lib/experiments/file-drop-zone.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import { isSessionFile } from '../model-calculator/session-files';

  import { delegationVerdict } from './delegation-verdict';
  import { evaluate, speedupCurve } from './economics';
  import { experiment } from './experiment';
  import Explanation from './explanation.svelte';
  import { bodyClasses, headingClasses, panelClasses } from './field-styles';
  import PipelineGantt from './pipeline-gantt.svelte';
  import type { Handoff } from './pipelining';
  import PresetPicker from './preset-picker.svelte';
  import { applyPreset, findPreset } from './presets';
  import type { PresetId } from './presets';
  import { defaultScenario, scenarioModels, toInputs } from './scenario';
  import type { Scenario } from './scenario';
  import ScenarioControls from './scenario-controls.svelte';
  import { estimateFill, readSessionEstimate } from './session-estimate';
  import SpeedupChart from './speedup-chart.svelte';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/delegation-economics` },
  ]);

  // svelte-ignore state_referenced_locally
  const { pricing } = data;

  let scenario = $state<Scenario>(defaultScenario(pricing.defaultModelId));
  let presetId = $state<PresetId | null>(null);
  let handoff = $state<Handoff>('barrier');
  let ready = $state(false);
  let startMessage = $state<string | null>(null);
  let sessionBusy = $state(false);
  let sessionProgress = $state<{ current: number; total: number } | null>(null);
  let sessionMessage = $state<string | null>(null);
  // A drop that changed nothing is a failure, so it is said in red under the zone.
  let sessionError = $state<string | null>(null);

  const models = $derived(scenarioModels(scenario, pricing.models));
  const inputs = $derived(toInputs(scenario, models.worker, models.solo));
  const evaluation = $derived(evaluate(inputs));
  const curve = $derived(speedupCurve(inputs));
  const verdict = $derived(delegationVerdict(evaluation, scenario.sharedTokens));

  const change = (patch: Partial<Scenario>, fromSession = false): void => {
    Object.assign(scenario, patch);
    presetId = null;
    startMessage = null;
    if (!fromSession) {
      sessionMessage = null;
      sessionError = null;
    }
  };

  const loadSample = (): void => {
    scenario = { ...defaultScenario(scenario.modelId), soloModelId: scenario.soloModelId };
    presetId = null;
    handoff = 'barrier';
    sessionMessage = null;
    sessionError = null;
    startMessage = startingPointMessage('sample', 'scenario');
  };

  const loadSessionFiles = async (pending: Promise<SourceFile[]>): Promise<void> => {
    sessionBusy = true;
    sessionMessage = null;
    sessionError = null;

    try {
      const files = await pending;

      if (files.length === 0) {
        sessionError = 'No session files were found, so nothing changed.';
        return;
      }

      sessionProgress = { current: 1, total: files.length };
      const estimate = await readSessionEstimate(files, (index) => {
        sessionProgress = { current: index + 1, total: files.length };
      });
      const fill = estimateFill(estimate);

      if (Object.keys(fill.patch).length > 0) {
        change(fill.patch, true);
        sessionMessage = fill.message;
      } else {
        sessionError = fill.message;
      }
    } catch {
      sessionError = 'Couldn’t read those files, so nothing changed.';
    } finally {
      sessionBusy = false;
      sessionProgress = null;
    }
  };

  const selectPreset = (id: PresetId): void => {
    const chosen = findPreset(id);
    if (!chosen) return;

    scenario = applyPreset(chosen, scenario);
    presetId = id;
    startMessage = null;
    sessionMessage = null;
    sessionError = null;
  };

  onMount(() => {
    ready = true;
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('delegation-economics', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        models: pricing.models,
        pricesUpdated: pricing.updated,
        scenario: () => $state.snapshot(scenario),
        presetId: () => presetId,
        handoff: () => handoff,
        change: (patch) => change(patch),
        selectPreset,
        loadSample,
        setHandoff: (next) => {
          handoff = next;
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
      How much faster is fanning out?
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Splitting a task across subagents feels like it should make it proportionally faster at about
      the same cost. It doesn’t. Serial work caps the speedup, integrating each worker’s report is
      serial too, and every worker reads the shared context for itself.
    </p>
  </header>

  <section aria-labelledby="scenario-heading" class="space-y-4">
    <div class="max-w-3xl space-y-1">
      <h2 id="scenario-heading" class={headingClasses}>Your task</h2>
      <p class={bodyClasses}>
        These numbers start as an example. Replace them with your own estimates, or drop a session
        you ran to fill in the minutes and the output.
      </p>
    </div>
    <StartingPoint noun="scenario" onSample={loadSample} disabled={!ready} message={startMessage} />
    <div class={panelClasses}>
      <ScenarioControls {scenario} models={pricing.models} onChange={(patch) => change(patch)} />
      <PresetPicker selected={presetId} {ready} onSelect={selectPreset} />
    </div>
    <FileDropZone
      class="max-w-3xl"
      title="Drop a Claude Code or Codex session here"
      draggingTitle="Drop to read the session"
      accept=".jsonl"
      keepFile={isSessionFile}
      busy={sessionBusy}
      progress={sessionProgress
        ? `Reading file ${sessionProgress.current} of ${sessionProgress.total}…`
        : sessionBusy
          ? 'Collecting files…'
          : null}
      error={sessionError}
      onFiles={loadSessionFiles}
    >
      <p>
        Reads the session’s active minutes, skipping any pause over five minutes, and its output
        tokens. A session can’t show the serial share or the integration minutes, so those stay
        yours to estimate. Claude Code keeps sessions in <code>~/.claude/projects</code> and Codex
        in <code>~/.codex/sessions</code>.
      </p>
    </FileDropZone>
    {#if sessionMessage}
      <SessionSummaryHeading title="Session estimate">
        {#snippet description()}{sessionMessage}{/snippet}
      </SessionSummaryHeading>
    {/if}
  </section>

  <!-- The panel is the page's one answer. The chart under it is the same answer for every worker
       count, so it needs no heading of its own. -->
  <section aria-labelledby="answer-heading" class="space-y-6">
    <h2 id="answer-heading" class="sr-only">The answer</h2>
    <VerdictPanel {verdict} label="Should you fan out?" testId="verdict" />
    <SpeedupChart
      {curve}
      workers={evaluation.workers}
      bestWorkers={evaluation.best.workers}
      ceiling={evaluation.ceiling}
      onSelect={(workers: number) => change({ workers })}
    />
  </section>

  <section aria-labelledby="handoff-heading" class="space-y-4">
    <div class="max-w-3xl space-y-1">
      <h2 id="handoff-heading" class={headingClasses}>Don’t make every item wait</h2>
      <p class={bodyClasses}>
        When work runs in stages, how items move between them matters as much as how many workers
        you have. Waiting for every item to finish one stage before starting the next means each
        stage takes as long as its slowest item. Passing each item along lets the slow ones overlap.
        Only wait when the next stage really needs all of the previous results, such as
        deduplicating findings.
      </p>
    </div>
    <PipelineGantt {ready} bind:handoff />
  </section>

  <section aria-labelledby="when-not-heading" class="space-y-3">
    <h2 id="when-not-heading" class={headingClasses}>When not to delegate</h2>
    <ul class="max-w-3xl list-disc space-y-1 pl-5 {bodyClasses}">
      <li>
        The task is smaller than the handoff: writing the brief and reading the report costs more.
      </li>
      <li>Every worker needs the same context, and it’s still changing.</li>
      <li>The interface the workers share isn’t settled yet.</li>
      <li>Integration eats the parallel savings, which the chart above shows as the downturn.</li>
      <li>There’s no independent test to tell you which results to accept.</li>
    </ul>
  </section>

  <section aria-labelledby="explanation-heading" class="space-y-4">
    <h2 id="explanation-heading" class={headingClasses}>How this is calculated</h2>
    <Explanation />
  </section>
</div>
