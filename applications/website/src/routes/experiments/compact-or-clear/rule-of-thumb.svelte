<script lang="ts">
  import ScrollTable from '$lib/experiments/scroll-table.svelte';
  import { formatCompactTokenCount as formatTokens } from '$lib/experiments/format';

  import { bodyClasses, headingClasses } from './field-styles';
  import type { SessionPricing } from './pricing';
  import { ruleOfThumbRows, turnsLabel } from './rule-of-thumb';
  import { findModel, switchModel } from './scenario';
  import type { Scenario } from './scenario';

  type Props = { pricing: SessionPricing; scenario: Scenario };

  const { pricing, scenario }: Props = $props();

  const model = $derived(findModel(pricing.models, scenario.modelId));
  const destination = $derived(switchModel(pricing.models, scenario.modelId, scenario.switchId));
  const rows = $derived(ruleOfThumbRows(pricing, scenario));

  const cellClasses = 'px-3 py-2 text-right tabular-nums';
</script>

<section aria-labelledby="rule-heading" class="max-w-3xl space-y-4">
  <h2 id="rule-heading" class={headingClasses}>The short version</h2>
  <div class="space-y-2">
    <p class={bodyClasses}>
      Requests until each move costs the same or less than keeping going on {model.name}. The rows
      use your scenario’s {formatTokens(scenario.baseline)}-token baseline, request sizes, summary
      size and auto-compaction setting.
    </p>
    <ScrollTable
      label="Requests until each move pays for itself"
      class="-mx-4 px-4 md:mx-0 md:px-0"
    >
      <table class="w-full min-w-[30rem] border-collapse text-sm" data-testid="rule-of-thumb">
        <caption class="sr-only">
          Requests until the move pays for itself, by starting context size.
        </caption>
        <thead>
          <tr
            class="border-b border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300"
          >
            <th scope="col" class="px-3 py-2 text-left font-semibold">Context now</th>
            <th scope="col" class="px-3 py-2 text-right font-semibold">Compact, cache warm</th>
            <th scope="col" class="px-3 py-2 text-right font-semibold">Compact, cache expired</th>
            <th scope="col" class="px-3 py-2 text-right font-semibold">
              Switch to {destination?.name ?? 'another model'}
            </th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.contextNow)}
            <tr class="border-b border-slate-200 dark:border-slate-700">
              <th scope="row" class="px-3 py-2 text-left font-semibold tabular-nums">
                {formatTokens(row.contextNow)}
              </th>
              <td class={cellClasses}>{turnsLabel(row.warm)}</td>
              <td class={cellClasses}>{turnsLabel(row.cold)}</td>
              <td class={cellClasses}>{turnsLabel(row.switch)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </ScrollTable>
    <p class={bodyClasses}>The switch column assumes a warm cache.</p>
  </div>
</section>
