<script lang="ts">
  import { CircleAlert, CircleCheck, Info, TriangleAlert } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  import { merge } from '$merge';

  import CodeText from './editor-fields/code-text.svelte';

  import { VERDICT_STEPS_LABEL, verdictToneLabels } from './verdict';
  import type { Verdict } from './verdict';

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

  const tone = $derived(verdict.tone ?? 'neutral');
  const steps = $derived((verdict.steps ?? []).filter((step) => step.trim() !== ''));
  const id = $props.id();
</script>

<!--
  The panel follows the site's callout recipe in `app.css`: a soft surface in the tone's color, a
  saturated 4px stripe on the leading edge with square corners on that side, and the icon in a
  column of its own so every line of text shares one left edge.
-->
<section aria-label={label} data-verdict-tone={tone} class={merge('verdict max-w-3xl', className)}>
  <span class="verdict-icon">
    {#if tone === 'good'}
      <CircleCheck aria-hidden="true" />
    {:else if tone === 'caution'}
      <TriangleAlert aria-hidden="true" />
    {:else if tone === 'problem'}
      <CircleAlert aria-hidden="true" />
    {:else}
      <Info aria-hidden="true" />
    {/if}
  </span>
  <div class="min-w-0 space-y-4">
    <div class="space-y-1.5">
      <!--
        Only the tone and headline are announced, so a changing detail or step list stays quiet.
        The icon and the color show the tone, and the headline says it, so the tone's own words
        are for a screen reader, which gets neither the icon nor the color.
      -->
      <div role="status" aria-live="polite" aria-atomic="true" aria-busy={busy} class="relative">
        {#if verdict.tone}
          <p data-testid="{testId}-tone" class="sr-only">{verdictToneLabels[verdict.tone]}</p>
        {/if}
        <p
          data-testid={testId}
          class="text-xl leading-7 font-bold text-pretty [overflow-wrap:anywhere] text-slate-900 dark:text-white"
        >
          <CodeText text={verdict.headline} />
        </p>
      </div>
      {#if verdict.detail}
        <p class="text-base leading-relaxed text-slate-700 dark:text-slate-300">
          <CodeText text={verdict.detail} />
        </p>
      {/if}
    </div>

    {#if steps.length > 0}
      <div class="space-y-1.5">
        <p id="{id}-steps" class="text-base font-semibold text-slate-900 dark:text-white">
          {VERDICT_STEPS_LABEL}
        </p>
        <!-- One step reads as a sentence. Several are a list whose markers hang in the icon's
             column, so their text keeps the panel's one left edge. -->
        <ul
          aria-labelledby="{id}-steps"
          data-testid="{testId}-steps"
          class={merge(
            'space-y-1 text-base leading-relaxed text-slate-800 dark:text-slate-200',
            steps.length > 1 ? 'list-outside list-disc' : 'list-none',
          )}
        >
          {#each steps as step, index (index)}
            <li class="[overflow-wrap:anywhere]"><CodeText text={step} /></li>
          {/each}
        </ul>
      </div>
    {/if}

    {@render children?.()}
  </div>
</section>

<style>
  .verdict {
    /* The colors the site's callouts use for a note, a success, a warning and a failure. */
    --verdict-base: rgb(8, 109, 221);

    display: grid;
    grid-template-columns: 1.25rem minmax(0, 1fr);
    column-gap: 0.75rem;
    padding: 1rem 1.25rem;
    border: 1px solid oklch(from var(--verdict-base) 85% 0.05 h);
    border-inline-start: 4px solid oklch(from var(--verdict-base) 55% 0.14 h);
    border-radius: 0 0.5rem 0.5rem 0;
    background-color: oklch(from var(--verdict-base) 94.5% 0.026 h);
  }
  .verdict[data-verdict-tone='good'] {
    --verdict-base: rgb(8, 185, 78);
  }
  .verdict[data-verdict-tone='caution'] {
    --verdict-base: rgb(236, 117, 0);
  }
  .verdict[data-verdict-tone='problem'] {
    --verdict-base: rgb(233, 49, 71);
  }
  /* The 20px icon sits in the middle of the headline's 28px first line. */
  .verdict-icon {
    display: flex;
    margin-top: 0.25rem;
    color: oklch(from var(--verdict-base) 35% 0.14 h);
  }
  .verdict-icon :global(svg) {
    width: 1.25rem;
    height: 1.25rem;
  }

  @media (prefers-color-scheme: dark) {
    .verdict {
      --verdict-base: rgb(2, 122, 255);

      border-color: oklch(from var(--verdict-base) 35% 0.08 h);
      border-inline-start-color: oklch(from var(--verdict-base) 70% 0.14 h);
      background-color: oklch(from var(--verdict-base) 20% 0.03 h);
    }
    .verdict[data-verdict-tone='good'] {
      --verdict-base: rgb(68, 207, 110);
    }
    .verdict[data-verdict-tone='caution'] {
      --verdict-base: rgb(233, 151, 63);
    }
    .verdict[data-verdict-tone='problem'] {
      --verdict-base: rgb(251, 70, 76);
    }
    .verdict-icon {
      color: oklch(from var(--verdict-base) 88% 0.12 h);
    }
  }

  @media (forced-colors: active) {
    .verdict {
      border-color: CanvasText;
    }
  }
</style>
