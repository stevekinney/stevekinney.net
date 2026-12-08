<script lang="ts">
  import { Check, X } from '@lucide/svelte';

  import { formatOklch } from './color-math';
  import CodeText from './code-text.svelte';
  import { contrastVerdict, summarizeContrast } from './display';
  import { bodyClasses, headingClasses, measureClasses } from './field-styles';
  import type { Theme } from './generate-theme';
  import PaleBrandWarning from './pale-brand-warning.svelte';
  import type { ThemeMode } from './roles';

  type Props = { theme: Theme; mode: ThemeMode };

  const { theme, mode }: Props = $props();

  const entries = $derived(theme.contrast[mode]);
  const summary = $derived(summarizeContrast(entries));
  const notes = $derived(theme.notes.filter((note) => !note.includes('primary fill is')));
</script>

<section aria-labelledby="contrast-heading" class="space-y-4">
  <div class="space-y-1">
    <h2 id="contrast-heading" class={headingClasses}>Contrast report</h2>
    <p class={bodyClasses}>
      The pairs in {mode} mode, measured the WCAG 2 way. {summary.requiredPassing} of
      {summary.requiredTotal} required pairs pass.
      {#if summary.advisoryFailing > 0}
        {summary.advisoryFailing}
        advisory {summary.advisoryFailing === 1 ? 'pair falls' : 'pairs fall'} short on purpose: shadcn
        keeps borders and inputs quiet, and a pale brand color cannot stand out on a white page.
      {/if}
      Switch the preview mode above to read the other mode.
    </p>
  </div>

  <PaleBrandWarning {theme} {mode} />

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    role="region"
    tabindex="0"
    aria-label="Contrast pairs in {mode} mode"
    class="focus-visible:outline-primary-600 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2"
  >
    <table class="w-full min-w-176 text-left text-sm" data-testid="contrast-table">
      <thead>
        <tr class="border-b border-slate-300 dark:border-slate-600">
          <th scope="col" class="py-2 pr-4 font-semibold">Pair</th>
          <th scope="col" class="py-2 pr-4 font-semibold">Sample</th>
          <th scope="col" class="py-2 pr-4 font-semibold">Ratio</th>
          <th scope="col" class="py-2 pr-4 font-semibold">Needs</th>
          <th scope="col" class="py-2 font-semibold">Result</th>
        </tr>
      </thead>
      <tbody class="text-slate-700 dark:text-slate-200">
        {#each entries as entry (`${entry.foreground}-${entry.background}`)}
          <tr class="border-b border-slate-200 dark:border-slate-700">
            <th scope="row" class="py-2 pr-4 align-top font-semibold">
              {entry.foreground} on {entry.background}
              <span class="block text-xs font-normal text-slate-600 dark:text-slate-300">
                {entry.description}
              </span>
            </th>
            <td class="py-2 pr-4 align-top">
              <span
                aria-hidden="true"
                class="inline-block rounded-md border border-slate-400 px-3 py-1 font-bold"
                style="background: {formatOklch(
                  theme.roles[mode][entry.background].color,
                )}; color: {formatOklch(theme.roles[mode][entry.foreground].color)}"
              >
                Aa
              </span>
            </td>
            <td class="py-2 pr-4 align-top tabular-nums">{entry.ratio}:1</td>
            <td class="py-2 pr-4 align-top">
              {entry.kind === 'text' ? 'Text' : 'Non-text'}, {entry.threshold}:1
              {entry.required ? '' : '(advisory)'}
            </td>
            <td class="py-2 align-top font-semibold">
              <span class="inline-flex items-center gap-1">
                {#if entry.passes}
                  <Check aria-hidden="true" class="size-4" />
                {:else}
                  <X aria-hidden="true" class="size-4" />
                {/if}
                {contrastVerdict(entry)}
              </span>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <div class="space-y-2">
    <h3 class="text-lg font-bold text-slate-900 dark:text-white">Notes from the generator</h3>
    <ul
      class="{measureClasses} list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300"
    >
      {#each notes as note, index (index)}
        <li><CodeText text={note} /></li>
      {/each}
    </ul>
  </div>
</section>
