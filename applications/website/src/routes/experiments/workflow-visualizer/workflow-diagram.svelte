<script lang="ts">
  import { explainedSteps } from './explained-steps';
  import FlowSteps from './flow-steps.svelte';
  import type { WorkflowDiagram } from './workflow-model';

  type Props = {
    diagram: WorkflowDiagram;
    selectedLine: number | null;
    onReveal: (line: number) => void;
  };

  const { diagram, selectedLine, onReveal }: Props = $props();

  const explained = $derived(explainedSteps(diagram.steps));
</script>

<div class="diagram">
  <div data-testid="workflow-start" class="start">
    {#if diagram.header}
      <p><code>{diagram.header.name}</code></p>
      {#if diagram.header.title}<p class="font-semibold">{diagram.header.title}</p>{/if}
      <p>{diagram.header.description}</p>
      {#if diagram.header.whenToUse}
        <p class="quiet">When to use it: {diagram.header.whenToUse}</p>
      {/if}
    {:else}
      <p>
        Its <code>meta</code> block doesn’t read, so Claude Code won’t list it. The checks say why.
      </p>
    {/if}
  </div>

  <div class="flow">
    {#if diagram.steps.length > 0}
      <p aria-hidden="true" class="line-heading">Line</p>
    {/if}
    <FlowSteps
      steps={diagram.steps}
      {selectedLine}
      {explained}
      {onReveal}
      empty="The script doesn’t do anything yet. Add an agent() call to see it here."
    />
  </div>
</div>

<style>
  .diagram {
    --flow-inset: 14px;
    --flow-panel: var(--color-slate-100);
    --flow-panel-inner: var(--color-slate-200);
    --flow-accent: var(--color-primary-700);

    container-type: inline-size;
    font-size: 16px;
    line-height: 24px;
  }

  .start {
    overflow-wrap: anywhere;
  }

  .start p:first-child code {
    font-size: 17px;
    font-weight: 700;
  }

  .start .quiet {
    color: var(--soft);
  }

  /* Every line number, however deep its step is, sits in one column down the left. */
  .flow {
    position: relative;
    padding-left: 46px;
    margin-top: 24px;
  }

  .line-heading,
  .flow :global(.line-number) {
    font-size: 13px;
    font-weight: var(--line-number-weight, 400);
    line-height: 24px;
    color: var(--line-number-color, var(--soft));
  }

  .line-heading {
    margin: 0 0 6px -46px;
  }

  .flow :global(.line-number) {
    position: absolute;
    left: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  @container (max-width: 480px) {
    .flow {
      --flow-inset: 10px;

      padding-left: 32px;
    }

    .line-heading {
      margin-left: -32px;
    }
  }

  @media (prefers-color-scheme: dark) {
    .diagram {
      --flow-panel: var(--color-slate-900);
      --flow-panel-inner: var(--color-slate-800);
      --flow-accent: var(--color-primary-300);
    }
  }
</style>
