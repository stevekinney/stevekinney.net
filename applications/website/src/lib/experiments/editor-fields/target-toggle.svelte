<script lang="ts">
  import { toggleOption, toggleTrack } from '$lib/experiments/toggle-styles';

  type Target = 'claude' | 'codex';

  const labels: Record<Target, string> = { claude: 'Claude Code', codex: 'Codex' };
  const targets = Object.keys(labels) as Target[];

  type Props = {
    value: Target;
    onChange: (target: Target) => void;
    /** The radio group's name, which tests and labels can select by. */
    name: string;
    /** The group's label. */
    legend?: string;
    disabled?: boolean;
  };

  const { value, onChange, name, legend = 'Export for', disabled = false }: Props = $props();
</script>

<fieldset class="min-w-0 space-y-1.5">
  <legend class="text-sm font-semibold text-slate-800 dark:text-slate-100">{legend}</legend>
  <div class="inline-flex max-w-full {toggleTrack}">
    {#each targets as option (option)}
      <label class="relative whitespace-nowrap {toggleOption(value === option)}">
        <input
          type="radio"
          {name}
          value={option}
          checked={value === option}
          {disabled}
          onchange={() => onChange(option)}
          class="sr-only"
        />
        {labels[option]}
      </label>
    {/each}
  </div>
</fieldset>
