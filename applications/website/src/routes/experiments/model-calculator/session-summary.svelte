<script lang="ts">
  import SessionSummaryHeading from '$lib/experiments/session-summary-heading.svelte';
  import ScrollTable from '$lib/experiments/scroll-table.svelte';
  import { TriangleAlert } from '@lucide/svelte';

  import Button from '$lib/components/button';

  import { calculateModelCost } from './calculate-cost';
  import { formatCompactTokenCount, formatCost, formatTokenCount } from '$lib/experiments/format';
  import { findModelPricing } from '$lib/experiments/model-pricing';
  import type { ModelPricing } from '$lib/experiments/model-pricing';
  import Disclosure from '$lib/experiments/disclosure.svelte';
  import type { SessionFormat, SessionUsage } from './session-usage';
  import { totalInputTokens } from './token-usage';

  type Props = {
    session: SessionUsage;
    models: ModelPricing[];
    /** Whether the token counts still match this session's totals. */
    totalsApplied: boolean;
    onApplyTotals: () => void;
    onClear: () => void;
  };

  const { session, models, totalsApplied, onApplyTotals, onClear }: Props = $props();

  const FORMAT_LABELS: Record<SessionFormat, string> = {
    'claude-code': 'Claude Code',
    codex: 'Codex',
  };

  const usageRows = $derived(
    session.models.map((entry) => {
      const pricing = findModelPricing(entry.model, models);

      return { ...entry, cost: pricing ? calculateModelCost(entry.usage, pricing, [entry]) : null };
    }),
  );

  const unpricedModels = $derived(
    usageRows.filter((row) => row.cost === null).map((row) => row.model),
  );
  const pricedCost = $derived(usageRows.reduce((sum, row) => sum + (row.cost ?? 0), 0));
  const subagentLogsMayBeMissing = $derived(
    session.reportedCost !== null &&
      pricedCost > 0 &&
      pricedCost <= session.reportedCost * 0.75 &&
      unpricedModels.length === 0 &&
      session.files.every(
        (file) => file.format === 'claude-code' && !/(^|\/)subagents\//.test(file.name),
      ),
  );
  const unrecognizedFiles = $derived(session.files.filter((file) => file.format === null));
  const unreadableLines = $derived(
    session.files.reduce((sum, file) => sum + file.unreadableLines, 0),
  );

  const statistics = $derived([
    { label: 'Requests', value: formatTokenCount(session.requests) },
    { label: 'Input tokens', value: formatCompactTokenCount(totalInputTokens(session.total)) },
    { label: 'Output tokens', value: formatCompactTokenCount(session.total.output) },
    {
      label: unpricedModels.length > 0 ? 'Cost of the listed models' : 'API-equivalent cost',
      value: unpricedModels.length === usageRows.length ? '—' : formatCost(pricedCost),
    },
  ]);

  const cell = 'px-3 py-2 text-right whitespace-nowrap tabular-nums';
</script>

<section
  aria-labelledby="session-summary-heading"
  class="space-y-5 border-t border-slate-200 pt-6 dark:border-slate-700"
>
  <SessionSummaryHeading
    id="session-summary-heading"
    title="Session usage"
    action={{ label: 'Clear session', run: onClear }}
  >
    {#snippet description()}
      {session.files.length === 1 ? '1 file' : `${session.files.length} files`} read in your browser.
    {/snippet}
  </SessionSummaryHeading>

  <dl class="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
    {#each statistics as statistic (statistic.label)}
      <div class="min-w-0">
        <dt class="text-sm text-slate-500 dark:text-slate-400">{statistic.label}</dt>
        <dd class="text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
          {statistic.value}
        </dd>
      </div>
    {/each}
  </dl>

  {#if !totalsApplied}
    <p
      class="flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-slate-700 dark:text-slate-200"
    >
      You've changed the token counts since loading this session, so the comparison no longer
      matches it.
      <Button variant="ghost" size="small" onclick={onApplyTotals}>Use the session's totals</Button>
    </p>
  {/if}

  <ScrollTable label="Session usage by model">
    <table class="w-full min-w-[44rem] border-collapse text-sm">
      <caption class="sr-only">Tokens and cost for each model the session used</caption>
      <thead>
        <tr
          class="border-b border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300"
        >
          <th scope="col" class="px-3 py-2 text-left font-semibold">Model</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Requests</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Uncached input</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Cached input</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Cache writes</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Output</th>
          <th scope="col" class="px-3 py-2 text-right font-semibold">Cost</th>
        </tr>
      </thead>
      <tbody>
        {#each usageRows as row (row.model)}
          <tr class="border-b border-slate-200 dark:border-slate-800">
            <th scope="row" class="px-3 py-2 text-left font-mono text-xs font-normal">
              {row.model}
            </th>
            <td class={cell}>{formatTokenCount(row.requests)}</td>
            <td class={cell}>{formatTokenCount(row.usage.uncachedInput)}</td>
            <td class={cell}>{formatTokenCount(row.usage.cacheRead)}</td>
            <td class={cell}>
              {formatTokenCount(row.usage.cacheWrite5m + row.usage.cacheWrite1h)}
            </td>
            <td class={cell}>{formatTokenCount(row.usage.output)}</td>
            <td class={cell}>
              {#if row.cost === null}
                <span class="text-slate-500 dark:text-slate-400">Not listed</span>
              {:else}
                {formatCost(row.cost)}
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </ScrollTable>

  <ul class="space-y-2 text-sm text-slate-600 dark:text-slate-300">
    {#if session.reportedCost !== null}
      <li>
        Claude Code recorded its own total of <span class="font-semibold"
          >{formatCost(session.reportedCost)}</span
        >.
        {#if subagentLogsMayBeMissing}
          The files you loaded account for substantially less. If the session used subagents, drop
          the folder named after the session ID alongside the main JSONL file to include their
          usage.
        {/if}
      </li>
    {/if}
    {#if unpricedModels.length > 0}
      <li>
        The price list doesn't include <span class="font-mono text-xs [overflow-wrap:anywhere]"
          >{unpricedModels.join(', ')}</span
        >, so {unpricedModels.length === 1 ? 'its' : 'their'} cost at API prices is left out. Every token
        still counts in the comparison below.
      </li>
    {/if}
  </ul>

  {#if unrecognizedFiles.length > 0 || unreadableLines > 0}
    <ul class="space-y-2 text-sm text-amber-800 dark:text-amber-300">
      {#if unrecognizedFiles.length > 0}
        <li class="flex items-start gap-2">
          <TriangleAlert aria-hidden="true" class="mt-0.5 size-4 flex-none" />
          <span>
            Skipped {unrecognizedFiles.length === 1 ? 'a file that isn’t' : 'files that aren’t'} a Claude
            Code or Codex session:
            <span class="font-mono text-xs break-all"
              >{unrecognizedFiles.map((file) => file.name).join(', ')}</span
            >
          </span>
        </li>
      {/if}
      {#if unreadableLines > 0}
        <li class="flex items-start gap-2">
          <TriangleAlert aria-hidden="true" class="mt-0.5 size-4 flex-none" />
          <span>
            {unreadableLines === 1 ? 'One line' : `${formatTokenCount(unreadableLines)} lines`}
            couldn't be read, which usually means a session was still being written. Everything else counted.
          </span>
        </li>
      {/if}
    </ul>
  {/if}

  <Disclosure summary="Files read">
    <ul class="space-y-1 text-sm">
      {#each session.files as file, index (index)}
        <li class="flex flex-wrap justify-between gap-x-4 text-slate-600 dark:text-slate-300">
          <span class="font-mono text-xs break-all">{file.name}</span>
          <span class="whitespace-nowrap">
            {file.format ? FORMAT_LABELS[file.format] : 'Not a session'} · {formatTokenCount(
              file.requests,
            )}
            {file.requests === 1 ? 'request' : 'requests'}
          </span>
        </li>
      {/each}
    </ul>
  </Disclosure>
</section>
