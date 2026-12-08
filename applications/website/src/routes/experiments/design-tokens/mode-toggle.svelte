<script lang="ts">
  import type { ThemeMode } from './roles';

  type Props = {
    /** What a screen reader calls the pair, such as "Preview mode". */
    label: string;
    mode: ThemeMode;
    onchange: (mode: ThemeMode) => void;
  };

  const { label, mode, onchange }: Props = $props();

  const options: { value: ThemeMode; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
</script>

<!-- The same pressed-button pair the other experiments use for a two-way choice. -->
<div
  role="group"
  aria-label={label}
  class="flex flex-none gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={mode === option.value}
      onclick={() => onchange(option.value)}
      class="focus-visible:outline-primary-600 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-slate-300 dark:text-slate-300 dark:hover:bg-slate-700 dark:aria-pressed:bg-slate-600 dark:aria-pressed:text-white dark:aria-pressed:ring-slate-500"
    >
      {option.label}
    </button>
  {/each}
</div>
