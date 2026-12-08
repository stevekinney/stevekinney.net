<script lang="ts">
  import { CircleAlert, CircleCheck, Info, TriangleAlert } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  import { merge } from '$merge';

  import { VERDICT_STEPS_LABEL, verdictToneLabels } from './verdict';
  import type { Verdict, VerdictTone } from './verdict';

  type Props = {
    verdict: Verdict;
    /** The panel's accessible name. */
    label?: string;
    /**
     * The `data-testid` of the headline. The next steps use `{testId}-steps`. Keep whatever the
     * page's Playwright spec already selects.
     */
    testId?: string;
    /** An edit hasn't been checked yet. Screen readers wait for the result instead of reading a stale one. */
    busy?: boolean;
    /** Extra content below the steps, such as the list of issues behind the headline. */
    children?: Snippet;
    class?: string;
  };

  const {
    verdict,
    label = 'Answer',
    testId = 'verdict',
    busy = false,
    children,
    class: className = '',
  }: Props = $props();

  const toneClasses: Record<VerdictTone | 'neutral', string> = {
    good: 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40',
    caution: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
    problem: 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40',
    neutral: 'border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60',
  };

  const iconClasses = 'mt-0.5 size-6 flex-none';

  const tone = $derived(verdict.tone ?? 'neutral');
  const steps = $derived((verdict.steps ?? []).filter((step) => step.trim() !== ''));
  const id = $props.id();
</script>

<section
  aria-label={label}
  data-verdict-tone={tone}
  class={merge('max-w-4xl space-y-3 rounded-lg border p-4 sm:p-5', toneClasses[tone], className)}
>
  <div class="flex items-start gap-3">
    {#if tone === 'good'}
      <CircleCheck
        aria-hidden="true"
        class="{iconClasses} text-emerald-700 dark:text-emerald-400"
      />
    {:else if tone === 'caution'}
      <TriangleAlert aria-hidden="true" class="{iconClasses} text-amber-700 dark:text-amber-300" />
    {:else if tone === 'problem'}
      <CircleAlert aria-hidden="true" class="{iconClasses} text-red-700 dark:text-red-400" />
    {:else}
      <Info aria-hidden="true" class="{iconClasses} text-slate-600 dark:text-slate-300" />
    {/if}
    <div class="min-w-0 space-y-1">
      <!-- Only the tone and headline are announced, so a changing detail or step list stays quiet. -->
      <div role="status" aria-live="polite" aria-atomic="true" aria-busy={busy} class="space-y-0.5">
        {#if verdict.tone}
          <p
            data-testid="{testId}-tone"
            class="text-xs font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-300"
          >
            {verdictToneLabels[verdict.tone]}
          </p>
        {/if}
        <p
          data-testid={testId}
          class="text-xl font-bold [overflow-wrap:anywhere] text-slate-900 dark:text-white"
        >
          {verdict.headline}
        </p>
      </div>
      {#if verdict.detail}
        <p class="text-sm text-slate-700 dark:text-slate-300">{verdict.detail}</p>
      {/if}
    </div>
  </div>

  {#if steps.length > 0}
    <div class="space-y-1.5">
      <p id="{id}-steps" class="text-sm font-semibold text-slate-900 dark:text-white">
        {VERDICT_STEPS_LABEL}
      </p>
      <ul
        aria-labelledby="{id}-steps"
        data-testid="{testId}-steps"
        class="list-disc space-y-1 pl-5 text-sm text-slate-800 dark:text-slate-200"
      >
        {#each steps as step, index (index)}
          <li class="[overflow-wrap:anywhere]">{step}</li>
        {/each}
      </ul>
    </div>
  {/if}

  {@render children?.()}
</section>
