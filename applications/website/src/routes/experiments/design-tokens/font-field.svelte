<script lang="ts">
  import { untrack } from 'svelte';

  import { errorClasses, fieldClasses, labelClasses } from './field-styles';
  import { googleFonts } from './google-fonts';

  type Props = {
    id: string;
    label: string;
    value: string;
    systemStack: string;
    onchange: (value: string) => string | null;
  };

  const { id, label, value, systemStack, onchange }: Props = $props();

  const presets = googleFonts.map(({ family, fallback }) => ({
    family,
    stack: `'${family}', ${fallback}`,
  }));

  let text = $state(untrack(() => value));
  let editing = $state(false);
  let error = $state<string | null>(null);
  let choosingCustom = $state(false);

  const isPreset = (stack: string): boolean =>
    stack === systemStack || presets.some((preset) => preset.stack === stack);
  const presetValue = $derived(!choosingCustom && isPreset(value) ? value : 'custom');

  $effect(() => {
    const next = value;

    untrack(() => {
      if (!editing) {
        text = next;
        if (isPreset(next)) choosingCustom = false;
      }
    });
  });

  const selectPreset = (event: Event & { currentTarget: HTMLSelectElement }): void => {
    const stack = event.currentTarget.value;
    choosingCustom = stack === 'custom';
    if (!choosingCustom) onchange(stack);
  };

  const handleInput = (event: Event & { currentTarget: HTMLInputElement }): void => {
    text = event.currentTarget.value;
    error = onchange(text);
  };

  const handleBlur = (): void => {
    editing = false;
    text = value;
    error = null;
  };
</script>

<div class="space-y-1.5">
  <label for={id} class={labelClasses}>{label}</label>
  <select {id} value={presetValue} onchange={selectPreset} class="{fieldClasses} block w-full">
    <option value={systemStack}>System font</option>
    <optgroup label="Google Fonts">
      {#each presets as preset (preset.family)}
        <option value={preset.stack}>{preset.family}</option>
      {/each}
    </optgroup>
    <option value="custom">Custom font stack</option>
  </select>
  {#if presetValue === 'custom'}
    <label for="{id}-custom" class="sr-only">{label} stack</label>
    <input
      id="{id}-custom"
      type="text"
      value={text}
      oninput={handleInput}
      onfocus={() => (editing = true)}
      onblur={handleBlur}
      autocomplete="off"
      spellcheck="false"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      class="{fieldClasses} w-full font-mono sm:text-sm"
    />
    {#if error}
      <p id="{id}-error" class={errorClasses}>{error}</p>
    {/if}
  {/if}
</div>
