<script lang="ts">
  import Disclosure from '$lib/experiments/disclosure.svelte';

  import { colorToHex, formatOklch } from './color-math';
  import { semanticColorNames } from './configuration';
  import { bodyClasses, headingClasses } from './field-styles';
  import type { Theme } from './generate-theme';
  import { namedColors } from './palette';
  import ScaleSwatches from './scale-swatches.svelte';
  import { scaleEntries } from './scales';

  type Props = { theme: Theme };

  const { theme }: Props = $props();

  let commonOpen = $state(false);
  let tableOpen = $state(false);

  const commonScales = $derived(namedColors.map((color) => theme.scales.named[color.name]));
  const groups = $derived([
    {
      id: 'brand',
      title: 'Brand',
      description:
        'Your color, and the second and third colors when they are on. Utilities such as bg-brand-500 and bg-brand-secondary-500.',
      scales: [theme.scales.brand, theme.scales.brandSecondary, theme.scales.brandTertiary].filter(
        (scale) => scale !== null,
      ),
    },
    {
      id: 'neutral',
      title: 'Neutral',
      description: 'Grays tinted toward the brand. They supply the surfaces, borders, and text.',
      scales: [theme.scales.neutral],
    },
    {
      id: 'semantic',
      title: 'Semantic',
      description:
        'Success, warning, info, and destructive. Each starts as green, amber, blue, or red and leans toward the brand’s hue, unless you set it by hand.',
      scales: semanticColorNames.map((name) => theme.scales.semantic[name]),
    },
  ]);
</script>

<section aria-labelledby="scales-heading" class="space-y-6">
  <div class="space-y-1">
    <h2 id="scales-heading" class={headingClasses}>Scales</h2>
    <p class={bodyClasses}>
      Every scale runs from 50 to 950. Each swatch shows its step and hex. The OKLCH values are in
      the table at the end of this section.
    </p>
  </div>

  {#each groups as group (group.id)}
    <section aria-labelledby="scales-{group.id}" class="space-y-4">
      <div class="space-y-1">
        <h3 id="scales-{group.id}" class="text-lg font-bold text-slate-900 dark:text-white">
          {group.title}
        </h3>
        <p class={bodyClasses}>{group.description}</p>
      </div>
      <div class="space-y-6">
        {#each group.scales as scale (scale.name)}
          <ScaleSwatches {scale} {theme} />
        {/each}
      </div>
    </section>
  {/each}

  <!-- The stylesheet leaves these out unless asked, and four of them repeat the semantic scales
       above, so they stay folded until someone wants them. -->
  <Disclosure
    summary="Common colors"
    detail="{commonScales.length} scales"
    bind:open={commonOpen}
    testId="common-scales"
  >
    {#if commonOpen}
      <div class="space-y-6">
        <p class="max-w-3xl text-sm text-slate-600 dark:text-slate-300">
          The named Tailwind colors, each leaning a few degrees toward the brand, on the same
          lightness steps. They ship in the token files. The stylesheet includes them only when you
          ask it to, under Files.
        </p>
        {#each commonScales as scale (scale.name)}
          <ScaleSwatches {scale} {theme} />
        {/each}
      </div>
    {/if}
  </Disclosure>

  <Disclosure summary="Every scale as a table" bind:open={tableOpen} testId="scale-tables">
    {#if tableOpen}
      <div class="space-y-6">
        {#each theme.scaleList as scale (scale.name)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <div
            role="region"
            tabindex="0"
            aria-label="{scale.name} values"
            class="focus-visible:outline-primary-600 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <table class="w-full min-w-96 text-left text-sm">
              <caption
                class="pb-2 text-left font-mono font-semibold text-slate-900 dark:text-white"
              >
                {scale.name}
              </caption>
              <thead>
                <tr class="border-b border-slate-300 dark:border-slate-600">
                  <th scope="col" class="py-1 pr-4 font-semibold">Step</th>
                  <th scope="col" class="py-1 pr-4 font-semibold">Hex</th>
                  <th scope="col" class="py-1 font-semibold">OKLCH</th>
                </tr>
              </thead>
              <tbody class="text-slate-700 dark:text-slate-200">
                {#each scaleEntries(scale) as { step, color } (step)}
                  <tr class="border-b border-slate-200 dark:border-slate-700">
                    <th scope="row" class="py-1 pr-4 font-semibold">{step}</th>
                    <td class="py-1 pr-4 font-mono">{colorToHex(color)}</td>
                    <td class="py-1 font-mono">{formatOklch(color)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/each}
      </div>
    {/if}
  </Disclosure>
</section>
