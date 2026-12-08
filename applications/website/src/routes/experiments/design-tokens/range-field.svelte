<script lang="ts">
  import { errorClasses, hintClasses, labelClasses } from './field-styles';

  type Props = {
    id: string;
    label: string;
    value: number;
    minimum: number;
    maximum: number;
    step: number;
    /** How the value reads next to the slider, such as `0.625 rem`. */
    format: (value: number) => string;
    description?: string;
    onchange: (value: number) => string | null;
  };

  const { id, label, value, minimum, maximum, step, format, description, onchange }: Props =
    $props();

  let error = $state<string | null>(null);

  const describedBy = $derived(
    error ? `${id}-error` : description ? `${id}-description` : undefined,
  );

  const handleInput = (event: Event & { currentTarget: HTMLInputElement }): void => {
    error = onchange(Number(event.currentTarget.value));
  };
</script>

<div class="space-y-1.5">
  <div class="flex items-baseline justify-between gap-3">
    <label for={id} class={labelClasses}>{label}</label>
    <span aria-hidden="true" class="text-sm text-slate-700 tabular-nums dark:text-slate-200">
      {format(value)}
    </span>
  </div>
  <input
    {id}
    type="range"
    min={minimum}
    max={maximum}
    {step}
    {value}
    oninput={handleInput}
    aria-valuetext={format(value)}
    aria-describedby={describedBy}
    class="focus-visible:outline-primary-600 dark:focus-visible:outline-primary-400 accent-primary-600 dark:accent-primary-400 w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
  />
  {#if error}
    <p id="{id}-error" class={errorClasses}>{error}</p>
  {:else if description}
    <p id="{id}-description" class={hintClasses}>{description}</p>
  {/if}
</div>
