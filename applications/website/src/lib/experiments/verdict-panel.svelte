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
  The answer is the largest thing on the page after its title. The icon carries the tone's color, and
  the text shrinks with its container, because an editor shows this in a narrow column.
-->
<section
  aria-label={label}
  data-verdict-tone={tone}
  class={merge('verdict max-w-[900px]', className)}
>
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
        <p data-testid={testId} class="title headline [overflow-wrap:anywhere]">
          <CodeText text={verdict.headline} />
        </p>
      </div>
      {#if verdict.detail}
        <p class="max-w-[760px] text-lg/7 text-(--soft)">
          <CodeText text={verdict.detail} />
        </p>
      {/if}
    </div>

    {#if steps.length > 0}
      <div class="space-y-1.5">
        <p id="{id}-steps" class="text-base font-semibold text-slate-900 dark:text-white">
          {VERDICT_STEPS_LABEL}
        </p>
        <!-- One step reads as a sentence. Several are a list. -->
        <ul
          aria-labelledby="{id}-steps"
          data-testid="{testId}-steps"
          class={merge(
            'space-y-1 text-base leading-relaxed text-slate-800 dark:text-slate-200',
            steps.length > 1 ? 'list-disc pl-5' : 'list-none',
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
    --tone: var(--accent);

    container-type: inline-size;
    padding-block: 14px;
  }

  .verdict[data-verdict-tone='good'] {
    --tone: oklch(0.52 0.14 150);
  }

  .verdict[data-verdict-tone='caution'] {
    --tone: oklch(0.56 0.14 55);
  }

  .verdict[data-verdict-tone='problem'] {
    --tone: oklch(0.54 0.2 25);
  }

  /* The icon opens the headline's first line, and every later line starts at the panel's edge. */
  .verdict-icon {
    float: left;
    margin: calc((var(--headline-line) - 28px) / 2) 12px 0 0;
    color: var(--tone);
  }

  .verdict-icon,
  .headline {
    --headline-size: clamp(27px, 7cqi, 64px);
    --headline-line: calc(var(--headline-size) * 1.04);
  }

  .verdict-icon :global(svg) {
    width: 28px;
    height: 28px;
  }

  .headline {
    font-size: var(--headline-size);
    line-height: var(--headline-line);
  }

  @media (prefers-color-scheme: dark) {
    .verdict[data-verdict-tone='good'] {
      --tone: oklch(0.78 0.16 150);
    }

    .verdict[data-verdict-tone='caution'] {
      --tone: oklch(0.8 0.14 65);
    }

    .verdict[data-verdict-tone='problem'] {
      --tone: oklch(0.72 0.17 25);
    }
  }
</style>
