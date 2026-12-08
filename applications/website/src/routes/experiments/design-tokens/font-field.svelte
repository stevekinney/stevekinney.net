<script lang="ts">
  import { untrack } from 'svelte';

  import { bodyClasses, errorClasses, fieldClasses, labelClasses } from './field-styles';

  type Props = {
    id: string;
    label: string;
    value: string;
    description?: string;
    onchange: (value: string) => string | null;
  };

  const { id, label, value, description, onchange }: Props = $props();

  let text = $state(untrack(() => value));
  let editing = $state(false);
  let error = $state<string | null>(null);

  $effect(() => {
    const next = value;

    untrack(() => {
      if (!editing) text = next;
    });
  });

  const describedBy = $derived(
    error ? `${id}-error` : description ? `${id}-description` : undefined,
  );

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
  <input
    {id}
    type="text"
    value={text}
    oninput={handleInput}
    onfocus={() => (editing = true)}
    onblur={handleBlur}
    autocomplete="off"
    spellcheck="false"
    aria-invalid={error ? true : undefined}
    aria-describedby={describedBy}
    class="{fieldClasses} w-full font-mono sm:text-sm"
  />
  {#if error}
    <p id="{id}-error" class={errorClasses}>{error}</p>
  {:else if description}
    <p id="{id}-description" class={bodyClasses}>{description}</p>
  {/if}
</div>
