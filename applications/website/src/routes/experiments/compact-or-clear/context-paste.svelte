<script lang="ts">
  import { formatCompactTokenCount as formatTokens } from '$lib/experiments/format';
  import PasteBox from '$lib/experiments/paste-box.svelte';

  import { parseContextReadout } from './context-readout';
  import type { ContextReadout } from './context-readout';
  import { codeClasses } from './field-styles';

  type Props = {
    /** Nothing works until the page has mounted. */
    disabled: boolean;
    onReadout: (readout: ContextReadout) => void;
  };

  const { disabled, onReadout }: Props = $props();

  let problem = $state<string | null>(null);
  let readout = $state<ContextReadout | null>(null);

  /** The text stays in the box either way, so the numbers it gave can be checked against it. */
  const apply = (text: string): void => {
    readout = null;
    problem = null;

    const result = parseContextReadout(text);

    if (!result.ok) {
      problem = result.error;

      return;
    }

    onReadout(result.readout);
    readout = result.readout;
  };
</script>

<PasteBox
  id="context-readout"
  label="Or paste what `/context` prints"
  action="Use these numbers"
  onSubmit={apply}
  message={readout?.summary}
  error={problem}
  {disabled}
  class="max-w-3xl"
>
  {#snippet help()}
    Run <code class={codeClasses}>/context</code> in Claude Code and paste all of it. It fills in Context
    now and the baseline prefix, and shows the breakdown from your readout.
  {/snippet}
</PasteBox>

{#if readout?.rows?.length}
  <div class="max-w-3xl space-y-2">
    <h3 class="font-semibold text-slate-900 dark:text-white">Where your context goes</h3>
    <dl class="divide-y divide-slate-200 dark:divide-slate-700">
      {#each readout.rows as row, index (`${row.label}-${index}`)}
        <div class="flex flex-wrap justify-between gap-x-4 py-1">
          <dt class="capitalize">{row.label}{row.deferred ? ' (deferred)' : ''}</dt>
          <dd class="tabular-nums">{formatTokens(row.tokens)} tokens</dd>
        </div>
      {/each}
    </dl>
    {#if readout.capacity !== undefined && readout.reportedUsed !== undefined}
      <p class="text-slate-600 dark:text-slate-300">
        Claude Code’s header reports {formatTokens(readout.reportedUsed)} used of
        {formatTokens(readout.capacity)} tokens. The resident rows add up to
        {formatTokens(readout.residentRowTotal ?? 0)}. Claude Code rounds counts, and the calculator
        uses only the categories it recognizes. Context now comes from the header.
      </p>
    {:else}
      <p class="text-slate-600 dark:text-slate-300">
        With no total in the header, Context now comes from the recognized resident rows. Free
        space, the buffer, and deferred rows are excluded.
      </p>
    {/if}
  </div>
{/if}
