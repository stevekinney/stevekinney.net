<script lang="ts">
  import type { WorkflowSummary } from './workflow-model';

  type Props = {
    summary: WorkflowSummary;
  };

  const { summary }: Props = $props();

  const counts = $derived([
    { name: 'agent call', count: summary.agentCalls, testId: 'summary-agents' },
    { name: 'fan-out', count: summary.fanOuts, testId: 'summary-fan-outs' },
    { name: 'phase', count: summary.phases, testId: 'summary-phases' },
  ]);

  const models = $derived(
    new Intl.ListFormat('en-US', { type: 'conjunction' }).formatToParts(summary.models),
  );

  const calls = (count: number, one: string, many: string): string =>
    `${count.toLocaleString('en-US')} ${count === 1 ? `call ${one}` : `calls ${many}`}`;
</script>

<div data-testid="summary" class="space-y-1">
  <dl>
    {#each counts as { name, count, testId } (name)}
      <div>
        <dt>{name}{count === 1 ? '' : 's'}</dt>
        <dd data-testid={testId}>{count.toLocaleString('en-US')}</dd>
      </div>
    {/each}
  </dl>
  {#if summary.agentCalls > 0}
    <p>
      {#if summary.models.length > 0}
        Runs on
        {#each models as part, index (index)}{#if part.type === 'element'}<code>{part.value}</code
            >{:else}{part.value}{/if}{/each}.
      {/if}
      {#if summary.sessionModelAgents > 0}
        {calls(summary.sessionModelAgents, 'uses', 'use')} your session’s model.
      {/if}
      {#if summary.unreadOptions > 0}
        {calls(summary.unreadOptions, 'has', 'have')} options that are set only when it runs.
      {/if}
    </p>
  {/if}
</div>

<style>
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 28px;
  }

  dl > div {
    display: flex;
    flex-direction: row-reverse;
    gap: 7px;
    align-items: baseline;
  }

  dd {
    font-size: 26px;
    font-weight: 700;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }

  p {
    color: var(--soft);
    overflow-wrap: anywhere;
  }

  code {
    font-size: 0.875em;
  }
</style>
