<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import LazySection from '$lib/experiments/lazy-section.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import { assessCache } from './calibrate';
  import type { Calibration } from './calibrate';
  import ContextPaste from './context-paste.svelte';
  import type { ContextReadout } from './context-readout';
  import { experiment } from './experiment';
  import { bodyClasses, headingClasses, panelClasses } from './field-styles';
  import { calibrationPatch, discardPatch, mergeBackup } from './import-state';
  import type { ImportedFields } from './import-state';
  import { paybacks, project } from './projection';
  import RuleOfThumb from './rule-of-thumb.svelte';
  import {
    clampTo,
    createScenario,
    findModel,
    isDefaultScenario,
    ranges,
    switchModel,
    toProjectionInputs,
  } from './scenario';
  import type { Scenario, ScenarioField } from './scenario';
  import ScenarioControls from './scenario-controls.svelte';
  import SpendChart from './spend-chart.svelte';
  import { buildVerdict, paybackSentences } from './verdict';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/compact-or-clear` },
  ]);

  // One state object. Everything on the page is derived from it.
  const calculator = $state({
    // The prices are fixed for the life of the page, so only their first value is wanted.
    scenario: untrack(() => createScenario(data.pricing)),
    calibration: null as Calibration | null,
    /** Fields still showing a value from the session, until the person edits them. */
    imported: {} as ImportedFields,
    backup: null as Partial<Scenario> | null,
  });

  const models = $derived(data.pricing.models);
  const scenario = $derived(calculator.scenario);
  const model = $derived(findModel(models, scenario.modelId));
  const destination = $derived(switchModel(models, scenario.modelId, scenario.switchId));
  const inputs = $derived(toProjectionInputs(scenario, models));
  const projection = $derived(project(inputs));
  const payback = $derived(paybacks(inputs, projection));
  const verdict = $derived(buildVerdict(projection, scenario.turns, destination?.name ?? null));
  const paybackText = $derived(
    paybackSentences(projection, payback, scenario.turns, destination?.name ?? null),
  );

  /** True while nothing has been changed, so the answer is about the example, not the reader. */
  const showingExample = $derived(
    calculator.calibration === null && isDefaultScenario(scenario, data.pricing),
  );

  let mounted = $state(false);
  let startingMessage = $state<string | null>(null);

  // The cache keeps aging while the page is open, so the assessment is measured against now, not
  // against the moment the files were read.
  let now = $state(Date.now());

  const assessment = $derived(
    calculator.calibration
      ? assessCache(calculator.calibration.lastTimestamp, now, scenario.ttl)
      : null,
  );

  // A cache setting that came from the session follows the assessment until the person sets it.
  $effect(() => {
    if (assessment && calculator.imported.warm && scenario.warm !== assessment.warm) {
      calculator.scenario.warm = assessment.warm;
    }
  });

  /** A person changed a control. */
  const change = (patch: Partial<Scenario>): void => {
    startingMessage = null;
    Object.assign(calculator.scenario, patch);
    for (const field of Object.keys(patch) as ScenarioField[]) delete calculator.imported[field];

    // A calibrated cache setting follows the TTL until the person sets it.
    if (patch.ttl !== undefined && calculator.imported.warm && calculator.calibration) {
      const next = assessCache(calculator.calibration.lastTimestamp, Date.now(), patch.ttl);
      if (next) calculator.scenario.warm = next.warm;
    }
  };

  const applyCalibration = (calibration: Calibration): void => {
    // A second session replaces the first. Whatever the first filled in and the person hasn't
    // edited goes back first, so a field the new session can't measure doesn't keep the old value.
    Object.assign(calculator.scenario, discardPatch(calculator.backup, calculator.imported));
    calculator.imported = {};

    now = Date.now();
    const next = assessCache(calibration.lastTimestamp, now, calibration.ttl ?? scenario.ttl);
    const { patch, imported } = calibrationPatch(calibration, next);

    calculator.backup = mergeBackup(
      calculator.scenario,
      calculator.backup,
      calculator.imported,
      imported,
    );
    Object.assign(calculator.scenario, patch);
    Object.assign(calculator.imported, imported);
    calculator.calibration = calibration;
  };

  const discardImport = (): void => {
    Object.assign(calculator.scenario, discardPatch(calculator.backup, calculator.imported));
    calculator.imported = {};
    calculator.backup = null;
    calculator.calibration = null;
  };

  /** Puts back the example numbers the page opened with. */
  const loadSample = (): void => {
    discardImport();
    Object.assign(calculator.scenario, createScenario(data.pricing));
    startingMessage = startingPointMessage('sample', 'scenario');
  };

  /** Numbers pasted from `/context`. They replace the two fields the readout measures. */
  const applyReadout = (readout: ContextReadout): void => {
    const patch: Partial<Scenario> = {
      contextNow: clampTo(ranges.contextNow, readout.contextNow),
    };
    if (readout.baseline !== null) patch.baseline = clampTo(ranges.baseline, readout.baseline);

    change(patch);
  };

  onMount(() => {
    mounted = true;
    const timer = setInterval(() => (now = Date.now()), 15_000);

    return () => clearInterval(timer);
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('compact-or-clear', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        pricing: data.pricing,
        scenario: () => $state.snapshot(calculator.scenario),
        calibration: () => $state.snapshot(calculator.calibration),
        imported: () => $state.snapshot(calculator.imported),
        assessment: () => assessment,
        change,
        applyReadout,
        discardImport,
        settled: tick,
      });
    }),
  );
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<div class="space-y-12">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Keep going, compact, or switch models?
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Every request re-reads your whole conversation, so a big context gets expensive. Compacting
      shrinks it and switching to a cheaper model lowers the price of each request, but each costs
      something once. Here is when that pays off.
    </p>
  </header>

  <section aria-labelledby="scenario-heading" class={panelClasses}>
    <div class="space-y-1">
      <h2 id="scenario-heading" class={headingClasses}>Describe your session</h2>
      <p class={bodyClasses}>
        Enter your own estimates,
        <a class="text-primary-700 dark:text-primary-300 underline" href="#calibrate-heading"
          >load a session</a
        >, or
        <a class="text-primary-700 dark:text-primary-300 underline" href="#context-readout"
          >paste <code>/context</code></a
        >.
      </p>
    </div>
    <ScenarioControls
      {scenario}
      {models}
      switchId={destination?.id ?? null}
      imported={calculator.imported}
      onChange={change}
    />
  </section>

  <section aria-labelledby="answer-heading" class="max-w-3xl space-y-3">
    <h2 id="answer-heading" class="sr-only">The answer</h2>
    {#if showingExample}
      <p class={bodyClasses} data-testid="example-note">
        This answer is for an example session. Drop a transcript, paste <code>/context</code>, or
        change the scenario to get yours.
      </p>
    {/if}
    <VerdictPanel {verdict} label="Answer" testId="verdict">
      <p class={bodyClasses} data-testid="paybacks">
        {paybackText.compact}
        {#if paybackText.switch}{paybackText.switch}{/if}
      </p>
    </VerdictPanel>
  </section>

  <section aria-labelledby="calibrate-heading" class="space-y-4">
    <div class="max-w-3xl space-y-1">
      <h2 id="calibrate-heading" class={headingClasses}>Start from your own session</h2>
      <p class={bodyClasses}>
        Drop a Claude Code transcript and the scenario fills in with your real context size, request
        sizes, model, cache state, and how much your compactions shrink the context.
      </p>
    </div>
    <StartingPoint
      noun="scenario"
      onSample={loadSample}
      disabled={!mounted}
      message={startingMessage}
    />
    <LazySection
      name="the session reader"
      load={() => import('./calibration-panel.svelte')}
      props={{
        calibration: calculator.calibration,
        models,
        assessment,
        cacheOverridden: calculator.calibration !== null && !calculator.imported.warm,
        baseline: scenario.baseline,
        onCalibrated: applyCalibration,
        onDiscard: discardImport,
        onUseBaseline: (baseline: number) => change({ baseline }),
      }}
    />
  </section>

  <ContextPaste disabled={!mounted} onReadout={applyReadout} />

  <section aria-labelledby="chart-heading" class="space-y-4">
    <h2 id="chart-heading" class={headingClasses}>What each move costs from here</h2>
    <SpendChart {projection} turns={scenario.turns} />
  </section>

  <RuleOfThumb pricing={data.pricing} {scenario} />

  <section aria-labelledby="explanation-heading" class="space-y-6">
    <h2 id="explanation-heading" class={headingClasses}>How this is calculated</h2>
    <LazySection
      name="the explanation"
      load={() => import('./explanation.svelte')}
      props={{
        model,
        destination,
        rates: inputs.rates,
        switchRates: inputs.switchRates,
        ttl: scenario.ttl,
        updated: data.pricing.updated,
      }}
    />
  </section>
</div>
