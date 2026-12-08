<script lang="ts">
  import { toggleOption, toggleTrack } from '$lib/experiments/toggle-styles';

  import { hintClasses, labelClasses } from './field-styles';

  type Option = { value: string; label: string };

  type Props = {
    id: string;
    label: string;
    value: string;
    options: Option[];
    onChange: (value: string) => void;
    hint?: string;
    /** Until the page hydrates, a click would be lost. */
    disabled?: boolean;
  };

  const { id, label, value, options, onChange, hint, disabled = false }: Props = $props();
</script>

<div class="space-y-1.5">
  <span id="{id}-label" class={labelClasses}>
    {label}
  </span>
  <div
    role="group"
    aria-labelledby="{id}-label"
    aria-describedby={hint ? `${id}-hint` : undefined}
    class="flex max-w-xl {toggleTrack}"
  >
    {#each options as option (option.value)}
      <button
        id="{id}-{option.value}"
        type="button"
        aria-pressed={value === option.value}
        {disabled}
        onclick={() => onChange(option.value)}
        class="flex-1 {toggleOption(value === option.value)}"
      >
        {option.label}
      </button>
    {/each}
  </div>
  {#if hint}
    <p id="{id}-hint" class={hintClasses}>{hint}</p>
  {/if}
</div>
