<script lang="ts">
  import { merge } from '$merge';
  import ScrollTable from '$lib/experiments/scroll-table.svelte';
  import { ArrowDown, ArrowUp, ArrowUpDown, TriangleAlert } from '@lucide/svelte';

  import { calculateModelCost, mayNeedLongPromptRates } from './calculate-cost';
  import { formatCompactTokenCount, formatCost, formatPrice } from '$lib/experiments/format';
  import { blendedPrice } from '$lib/experiments/model-pricing';
  import type { ModelPricing, PricingRates } from '$lib/experiments/model-pricing';
  import type { SessionUsage } from './session-usage';
  import type { TokenUsage } from './token-usage';

  type SortKey = 'name' | 'input' | 'cachedInput' | 'output' | 'blended' | 'cost';
  type SortDirection = 'ascending' | 'descending';

  type Props = {
    models: ModelPricing[];
    usage: TokenUsage;
    /** Catalog IDs of the models a loaded session actually used. */
    usedModelIds?: ReadonlySet<string>;
    session?: SessionUsage | null;
  };

  const { models, usage, usedModelIds = new Set(), session = null }: Props = $props();

  // Cheapest first, so the top row answers the page's question.
  let sortKey = $state<SortKey | null>('cost');
  let sortDirection = $state<SortDirection>('ascending');

  const rows = $derived(
    models.map((model, index) => ({
      model,
      index,
      blended: blendedPrice(model),
      cost: calculateModelCost(usage, model, session?.models),
    })),
  );

  type Row = (typeof rows)[number];

  const maximumCost = $derived(rows.reduce((largest, row) => Math.max(largest, row.cost), 0));

  const sortValue = (row: Row, key: SortKey): number | string => {
    if (key === 'name') return `${row.model.name} ${row.model.variant ?? ''}`;
    if (key === 'blended') return row.blended;
    if (key === 'cost') return row.cost;

    return row.model[key];
  };

  // Ties keep the order of `model-pricing.toml`.
  const sortedRows = $derived.by(() => {
    if (sortKey === null) return rows;

    const key = sortKey;
    const direction = sortDirection === 'ascending' ? 1 : -1;

    return [...rows].sort((first, second) => {
      const a = sortValue(first, key);
      const b = sortValue(second, key);
      const comparison =
        typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : Number(a) - Number(b);

      return comparison * direction || first.index - second.index;
    });
  });

  const sortBy = (key: SortKey): void => {
    if (sortKey === key) {
      sortDirection = sortDirection === 'ascending' ? 'descending' : 'ascending';
    } else {
      sortKey = key;
      sortDirection = 'ascending';
    }
  };

  const exceedsPromptLimit = (model: ModelPricing): boolean =>
    session !== null &&
    model.maximumPromptTokens !== undefined &&
    session.largestPrompt > model.maximumPromptTokens;

  const hasCacheWritePrices = (model: PricingRates): boolean =>
    model.cacheWrite5m !== undefined || model.cacheWrite1h !== undefined;

  const numericCell = 'px-3 py-3 text-right align-top whitespace-nowrap tabular-nums';
</script>

{#snippet sortableHeader(key: SortKey, label: string, align: 'left' | 'right')}
  <th
    scope="col"
    aria-sort={sortKey === key ? sortDirection : undefined}
    class="px-3 py-2 font-semibold {align === 'right' ? 'text-right' : 'text-left'}"
  >
    <button
      type="button"
      onclick={() => sortBy(key)}
      class="focus-visible:outline-primary-600 inline-flex cursor-pointer items-center gap-1 rounded whitespace-nowrap hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:text-white {align ===
      'right'
        ? 'flex-row-reverse'
        : ''}"
    >
      {label}
      {#if sortKey !== key}
        <ArrowUpDown aria-hidden="true" class="size-3.5 opacity-40" />
      {:else if sortDirection === 'ascending'}
        <ArrowUp aria-hidden="true" class="size-3.5" />
      {:else}
        <ArrowDown aria-hidden="true" class="size-3.5" />
      {/if}
    </button>
  </th>
{/snippet}

{#snippet price(short: number, long?: number)}
  {formatPrice(short)}
  {#if long !== undefined}
    <span class="block text-xs text-slate-600 dark:text-slate-300">{formatPrice(long)}</span>
  {/if}
{/snippet}

<ScrollTable label="Model pricing comparison" class="-mx-4 px-4 md:mx-0 md:px-0">
  <table class="w-full min-w-[56rem] border-collapse text-sm">
    <caption class="sr-only">
      Prices in US dollars per million tokens, and what the token counts above cost on each model.
      Select a column heading to sort by it.
    </caption>
    <thead>
      <tr class="text-slate-600 dark:text-slate-300">
        {@render sortableHeader('name', 'Model', 'left')}
        {@render sortableHeader('cost', 'Cost', 'right')}
        {@render sortableHeader('input', 'Uncached input', 'right')}
        {@render sortableHeader('cachedInput', 'Cached input', 'right')}
        <th scope="col" class="px-3 py-2 text-right font-semibold">
          Cache writes
          <span class="block text-xs font-normal">5 minutes / 1 hour</span>
        </th>
        {@render sortableHeader('output', 'Output', 'right')}
        {@render sortableHeader('blended', '1M in + 1M out', 'right')}
      </tr>
    </thead>
    <tbody>
      {#each sortedRows as row (row.model.id)}
        {@const used = usedModelIds.has(row.model.id)}
        {@const tier = row.model.longPrompt}
        <tr
          class={used
            ? 'bg-primary-50 dark:bg-primary-950/40'
            : 'even:bg-slate-50 dark:even:bg-slate-800/40'}
        >
          <th scope="row" class="min-w-52 px-3 py-3 text-left align-top font-normal">
            <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <!-- On a phone some badges fit beside the name and some don't, so they all go below. A
                   row with a long-prompt rate keeps its badge, which must stay level with a price. -->
              <span
                class={merge(
                  'font-semibold text-slate-900 dark:text-white',
                  !tier && 'max-md:basis-full',
                )}
              >
                {row.model.name}
              </span>
              {#if row.model.variant}
                <span
                  class="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                >
                  {row.model.variant}
                </span>
              {/if}
              {#if tier}
                <span
                  class="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                >
                  ≤{formatCompactTokenCount(tier.above)}
                </span>
              {/if}
              {#if used}
                <span
                  class="bg-primary-100 text-primary-800 dark:bg-primary-900/60 dark:text-primary-200 rounded px-1.5 py-0.5 text-xs font-semibold"
                >
                  In session
                </span>
              {/if}
              {#if row.model.maximumPromptTokens !== undefined && exceedsPromptLimit(row.model)}
                {@const warning = `This price covers prompts up to ${formatCompactTokenCount(row.model.maximumPromptTokens)} tokens. The session sent larger ones, which cost more.`}
                <span class="group relative inline-flex">
                  <button
                    type="button"
                    aria-label={warning}
                    class="focus-visible:outline-primary-600 inline-flex cursor-help rounded text-amber-700 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-amber-300"
                  >
                    <TriangleAlert aria-hidden="true" class="size-4" />
                  </button>
                  <span
                    role="tooltip"
                    aria-hidden="true"
                    class="pointer-events-none invisible absolute top-1/2 left-full z-10 ml-2 w-56 -translate-y-1/2 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-normal text-white opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 dark:bg-slate-100 dark:text-slate-900"
                  >
                    {warning}
                  </span>
                </span>
              {/if}
            </span>
            <!-- The second line of every price in the row is its long-prompt rate, so its label is
                 the second line here. -->
            {#if tier}
              <span class="block text-xs text-slate-600 dark:text-slate-300">
                Over {formatCompactTokenCount(tier.above)} input tokens
              </span>
            {/if}
            <span class="block text-xs text-slate-500 dark:text-slate-400">
              {row.model.provider}
            </span>
          </th>
          <td class="{numericCell} align-top md:w-40">
            <span class="font-semibold text-slate-900 dark:text-white">{formatCost(row.cost)}</span>
            {#if !session && mayNeedLongPromptRates(usage, row.model)}
              <span class="block text-xs text-slate-600 dark:text-slate-300">Short prompts</span>
            {/if}
            <span
              aria-hidden="true"
              class="mt-1.5 hidden h-1.5 overflow-hidden rounded-full bg-slate-100 md:block dark:bg-slate-800"
            >
              <span
                class="bg-primary-500 dark:bg-primary-400 block h-full rounded-full"
                style:width="{maximumCost > 0 ? (row.cost / maximumCost) * 100 : 0}%"
              ></span>
            </span>
          </td>
          <td class={numericCell}>{@render price(row.model.input, tier?.input)}</td>
          <td class={numericCell}>{@render price(row.model.cachedInput, tier?.cachedInput)}</td>
          <td class={numericCell}>
            {#if hasCacheWritePrices(row.model)}
              {formatPrice(row.model.cacheWrite5m ?? row.model.input)}
              <span class="text-slate-400 dark:text-slate-500">/</span>
              {formatPrice(row.model.cacheWrite1h ?? row.model.input)}
              {#if tier}
                <span class="block text-xs text-slate-600 dark:text-slate-300">
                  {formatPrice(tier.cacheWrite5m ?? tier.input)} / {formatPrice(
                    tier.cacheWrite1h ?? tier.input,
                  )}
                </span>
              {/if}
            {:else}
              <span aria-hidden="true" class="text-slate-400 dark:text-slate-500">—</span>
              <span class="sr-only">Billed as uncached input</span>
            {/if}
          </td>
          <td class={numericCell}>{@render price(row.model.output, tier?.output)}</td>
          <td class={numericCell}
            >{@render price(row.blended, tier ? blendedPrice(tier) : undefined)}</td
          >
        </tr>
      {/each}
    </tbody>
  </table>
</ScrollTable>
