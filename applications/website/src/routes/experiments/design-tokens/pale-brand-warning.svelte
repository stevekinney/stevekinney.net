<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';

  import type { Theme } from './generate-theme';
  import type { ThemeMode } from './roles';

  type Props = { theme: Theme; mode: ThemeMode };

  const { theme, mode }: Props = $props();

  const entry = $derived(
    theme.contrast[mode].find(
      (pair) => pair.foreground === 'primary' && pair.background === 'background',
    ),
  );
</script>

{#if entry && !entry.passes}
  <p
    data-testid="pale-brand-warning"
    class="flex max-w-3xl gap-2 text-sm text-slate-700 dark:text-slate-200"
  >
    <TriangleAlert
      aria-hidden="true"
      class="mt-0.5 size-4 flex-none text-amber-600 dark:text-amber-400"
    />
    <span>
      <strong>Heads up:</strong> in {mode} mode the primary fill is {entry.ratio}:1 against the
      background, below {entry.threshold}:1, so primary buttons will not stand out from the page. A
      darker brand color fixes it. The generator keeps your brand color exact instead of moving it.
    </span>
  </p>
{/if}
