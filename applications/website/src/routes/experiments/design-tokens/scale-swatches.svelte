<script lang="ts">
  import { colorToHex, formatOklch } from './color-math';
  import type { Theme } from './generate-theme';
  import { scaleEntries } from './scales';
  import type { Scale } from './scales';

  type Props = {
    scale: Scale;
    theme: Theme;
  };

  const { scale, theme }: Props = $props();

  const entries = $derived(scaleEntries(scale));
  // Only these scales are in the default stylesheet. The rest are Tailwind's names, or opt-in.
  const inStylesheet = $derived(scale.name.startsWith('brand') || scale.name === 'neutral');
</script>

<div class="space-y-2" role="group" aria-label="{scale.name} scale">
  <div class="flex flex-wrap items-baseline gap-x-3">
    <h4 class="font-mono text-sm font-semibold text-slate-900 dark:text-white">{scale.name}</h4>
    <span class="text-xs text-slate-600 dark:text-slate-300">
      {scale.hue === null ? 'no hue' : `hue ${Math.round(scale.hue)}°`}
    </span>
    {#if inStylesheet}
      <code class="text-xs text-slate-600 dark:text-slate-300">bg-{scale.name}-500</code>
    {/if}
  </div>
  <ol class="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
    {#each entries as { step, color } (step)}
      {@const marked = scale.seedStep === step && scale.seed !== null}
      <li class="space-y-1" title="{colorToHex(color)}: {formatOklch(color)}">
        <div
          class="h-10 rounded-md border {marked
            ? 'ring-primary-600 dark:ring-primary-400 border-slate-900 ring-2 ring-offset-2 ring-offset-white dark:border-white dark:ring-offset-slate-900'
            : 'border-slate-300 dark:border-slate-600'}"
          style="background: {formatOklch(color)}"
        ></div>
        <p class="text-xs font-semibold text-slate-900 dark:text-white">{step}</p>
        <p class="font-mono text-xs text-slate-600 dark:text-slate-300">{colorToHex(color)}</p>
        {#if marked}
          <p class="text-xs font-semibold text-slate-900 dark:text-white">
            {scale.name === 'brand' && theme.brand.step === step ? 'Your color' : 'Seed'}
          </p>
        {/if}
      </li>
    {/each}
  </ol>
</div>
