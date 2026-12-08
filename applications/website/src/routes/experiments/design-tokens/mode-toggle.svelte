<script lang="ts">
  import { toggleOption, toggleTrack } from '$lib/experiments/toggle-styles';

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
<div role="group" aria-label={label} class="flex flex-none {toggleTrack}">
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={mode === option.value}
      onclick={() => onchange(option.value)}
      class={toggleOption(mode === option.value)}
    >
      {option.label}
    </button>
  {/each}
</div>
