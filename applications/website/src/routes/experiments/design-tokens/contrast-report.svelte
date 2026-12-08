<script lang="ts">
  import { Check, X } from '@lucide/svelte';

  import Button from '$lib/components/button';
  import Disclosure from '$lib/experiments/disclosure.svelte';
  import ScrollTable from '$lib/experiments/scroll-table.svelte';

  import { formatOklch } from './color-math';
  import CodeText from './code-text.svelte';
  import {
    contrastRowDetail,
    contrastVerdict,
    groupContrast,
    previewStyle,
    summarizeContrast,
  } from './display';
  import { bodyClasses, headingClasses, measureClasses } from './field-styles';
  import type { Theme } from './generate-theme';
  import ModeToggle from './mode-toggle.svelte';
  import type { ContrastEntry, RoleName, ThemeMode } from './roles';

  type Props = {
    theme: Theme;
    mode: ThemeMode;
    onmodechange: (mode: ThemeMode) => void;
  };

  const { theme, mode, onmodechange }: Props = $props();

  // A line is drawn as a line. Every other non-text role is a fill.
  const lineRoles: readonly RoleName[] = [
    'border',
    'input',
    'ring',
    'sidebar-border',
    'sidebar-ring',
  ];

  let showAll = $state(false);

  const entries = $derived(theme.contrast[mode]);
  const summary = $derived(summarizeContrast(entries));
  const groups = $derived(groupContrast(entries));
  const rows = $derived(showAll ? [...groups.shortfalls, ...groups.passing] : groups.shortfalls);
  const quietBorders = $derived(
    groups.shortfalls.some((entry) => !entry.required && entry.foreground === 'border'),
  );
  const notes = $derived(theme.notes.filter((note) => !note.includes('primary fill is')));

  const roleColor = (role: RoleName): string => formatOklch(theme.roles[mode][role].color);
  const rowKey = (entry: ContrastEntry): string => entry.description;
</script>

<section aria-labelledby="contrast-heading" class="space-y-4">
  <div class="flex max-w-3xl flex-wrap items-center justify-between gap-3">
    <h2 id="contrast-heading" class={headingClasses}>Contrast report</h2>
    <ModeToggle label="Contrast report mode" {mode} onchange={onmodechange} />
  </div>
  <p class={bodyClasses} data-testid="contrast-summary">
    In {mode} mode, {summary.requiredPassing} of {summary.requiredTotal} required pairs pass at both full
    precision and exported 8-bit hex.
    {#if summary.advisoryFailing > 0}
      {summary.advisoryFailing}
      advisory {summary.advisoryFailing === 1 ? 'pair falls' : 'pairs fall'} short{quietBorders
        ? ', because decorative borders are included'
        : ''}.
    {/if}
  </p>

  <div id="contrast-pairs" class="max-w-3xl">
    <ScrollTable label="Contrast pairs in {mode} mode">
      {#if rows.length === 0}
        <p class="text-base text-slate-700 dark:text-slate-200">
          Every pair reaches its ratio in {mode} mode.
        </p>
      {:else}
        <table class="w-full text-left text-sm" data-testid="contrast-table">
          <thead>
            <tr class="border-b border-slate-300 dark:border-slate-600">
              <th scope="col" class="py-2 pr-3 font-semibold">Pair</th>
              <th scope="col" class="py-2 pr-3 font-semibold">Ratio</th>
              <th scope="col" class="py-2 font-semibold">Result</th>
            </tr>
          </thead>
          <tbody class="text-slate-700 dark:text-slate-200">
            {#each rows as entry (rowKey(entry))}
              {@const detail = contrastRowDetail(entry)}
              <tr class="border-b border-slate-200 dark:border-slate-700">
                <th scope="row" class="py-2 pr-3 align-top font-semibold">
                  <span class="flex items-start gap-3">
                    <!-- Text pairs show letters. A non-text pair shows the thing itself, a line or a
                       fill, since letters in a border color say nothing about a border. -->
                    <span
                      aria-hidden="true"
                      class="flex h-8 w-10 flex-none items-center justify-center rounded-md border border-slate-400 text-sm font-bold dark:border-slate-500"
                      style="{entry.backgroundCss
                        ? previewStyle(theme, mode)
                        : ''}; background: {entry.backgroundCss ??
                        roleColor(entry.background)}; color: {roleColor(entry.foreground)}"
                    >
                      {#if entry.kind === 'text'}
                        Aa
                      {:else if lineRoles.includes(entry.foreground)}
                        <span class="h-4 w-6 rounded-sm border-2 border-current"></span>
                      {:else}
                        <span class="h-4 w-6 rounded-sm bg-current"></span>
                      {/if}
                    </span>
                    <span class="min-w-0 [overflow-wrap:anywhere]">
                      {#if entry.backgroundCss}
                        {entry.description}
                      {:else}
                        {entry.foreground} on {entry.background}
                      {/if}
                      {#if detail && !entry.backgroundCss}
                        <span class="block text-xs font-normal text-slate-600 dark:text-slate-300">
                          {detail}
                        </span>
                      {/if}
                    </span>
                  </span>
                </th>
                <td class="py-2 pr-3 align-top whitespace-nowrap tabular-nums">
                  {entry.ratio}:1
                  <span class="block text-xs text-slate-600 dark:text-slate-300">
                    <span class="sr-only">{entry.kind === 'text' ? 'Text' : 'Non-text'},</span>
                    needs {entry.threshold}:1
                  </span>
                </td>
                <td class="py-2 align-top font-semibold">
                  <span class="inline-flex items-center gap-1 whitespace-nowrap">
                    {#if entry.passes}
                      <Check aria-hidden="true" class="size-4" />
                    {:else}
                      <X aria-hidden="true" class="size-4" />
                    {/if}
                    {contrastVerdict(entry)}
                  </span>
                  {#if !entry.required}
                    <span class="block text-xs font-normal text-slate-600 dark:text-slate-300">
                      Advisory
                    </span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </ScrollTable>
  </div>

  <Button
    variant="secondary"
    size="small"
    aria-expanded={showAll}
    aria-controls="contrast-pairs"
    onclick={() => (showAll = !showAll)}
  >
    {showAll ? 'Show only the pairs that fall short' : `Show all ${entries.length} pairs`}
  </Button>

  {#if notes.length > 0}
    <div class="max-w-3xl">
      <Disclosure summary="How these colors were chosen" detail="{notes.length} notes">
        <ul
          class="{measureClasses} list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300"
        >
          {#each notes as note, index (index)}
            <li><CodeText text={note} /></li>
          {/each}
        </ul>
      </Disclosure>
    </div>
  {/if}
</section>
