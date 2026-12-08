<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  import { merge } from '$merge';

  type Props = {
    summary: string;
    /** A count or other short fact at the end of the summary row. */
    detail?: string;
    open?: boolean;
    /** Drops the body’s padding, for a table or a scrolling region that runs edge to edge. */
    flush?: boolean;
    testId?: string;
    class?: string;
    children: Snippet;
  };

  let {
    summary,
    detail,
    open = $bindable(false),
    flush = false,
    testId,
    class: className = '',
    children,
  }: Props = $props();
</script>

<!-- The one disclosure the experiments share: a bordered row with a chevron, the way the skill and
     agent editors draw their groups, in place of the browser’s own triangle. -->
<details
  bind:open
  data-testid={testId}
  class={merge(
    'group/disclosure rounded-lg border border-slate-200 dark:border-slate-700',
    className,
  )}
>
  <summary
    class="focus-visible:outline-primary-600 flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 dark:hover:bg-slate-800/60 [&::-webkit-details-marker]:hidden"
  >
    <span class="flex items-center gap-1.5">
      <ChevronRight
        aria-hidden="true"
        class="size-4 flex-none text-slate-500 transition-transform group-open/disclosure:rotate-90 dark:text-slate-400"
      />
      <span class="text-base font-semibold text-slate-800 dark:text-slate-100">{summary}</span>
    </span>
    {#if detail}
      <span class="text-sm text-slate-600 tabular-nums dark:text-slate-300">{detail}</span>
    {/if}
  </summary>
  <div class={merge('border-t border-slate-200 dark:border-slate-700', flush ? '' : 'px-4 py-4')}>
    {@render children()}
  </div>
</details>
