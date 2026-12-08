<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  type Props = {
    summary: string;
    /** A count or other short fact at the end of the summary row. */
    detail?: string;
    open?: boolean;
    testId?: string;
    children: Snippet;
  };

  let { summary, detail, open = $bindable(false), testId, children }: Props = $props();
</script>

<!-- The bordered, chevron disclosure the skill and agent editors use, in place of the browser's
     own triangle. -->
<details
  bind:open
  data-testid={testId}
  class="group rounded-lg border border-slate-200 dark:border-slate-700"
>
  <summary
    class="focus-visible:outline-primary-600 flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 dark:hover:bg-slate-800/60 [&::-webkit-details-marker]:hidden"
  >
    <span class="flex items-center gap-1.5">
      <ChevronRight
        aria-hidden="true"
        class="size-4 flex-none text-slate-500 transition-transform group-open:rotate-90 dark:text-slate-400"
      />
      <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">{summary}</span>
    </span>
    {#if detail}
      <span class="text-sm text-slate-600 tabular-nums dark:text-slate-300">{detail}</span>
    {/if}
  </summary>
  <div class="border-t border-slate-200 px-4 py-4 dark:border-slate-700">
    {@render children()}
  </div>
</details>
