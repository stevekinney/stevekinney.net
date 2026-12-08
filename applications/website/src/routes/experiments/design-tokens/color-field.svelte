<script lang="ts">
  import { untrack } from 'svelte';

  import { normalizeHex } from './color-math';
  import { errorClasses, fieldClasses, hintClasses, labelClasses } from './field-styles';

  type Props = {
    id: string;
    label: string;
    /** The color the theme uses now, as lowercase six-digit hex. */
    value: string;
    description?: string;
    error?: string | null;
    /** Applies a valid color. Returns a sentence when the theme refused it, or null. */
    onchange: (hex: string) => string | null;
  };

  let { id, label, value, description, onchange, error = $bindable(null) }: Props = $props();

  let text = $state(untrack(() => value));
  let editing = $state(false);

  // The color can change from outside, such as a reset or a shared link. Show it, unless the
  // person is in the middle of typing in this field.
  $effect(() => {
    const next = value;

    untrack(() => {
      if (!editing) text = next;
    });
  });

  const describedBy = $derived(
    error ? `${id}-error` : description ? `${id}-description` : undefined,
  );

  const hexDigits = (input: string): string => input.trim().replace(/^#/, '');

  const handleText = (event: Event & { currentTarget: HTMLInputElement }): void => {
    text = event.currentTarget.value;

    // Three digits are a complete hex color, but typing "4f4" on the way to "4f46e5" must not
    // apply #44ff44. A paste or leaving the box does apply it.
    const pasted = event instanceof InputEvent && event.inputType === 'insertFromPaste';
    if (hexDigits(text).length === 3 && !pasted && normalizeHex(text) !== null) {
      error = null;

      return;
    }

    const hex = normalizeHex(text);
    if (hex === null) {
      error = `“${text.trim()}” isn’t a complete hex color. Use three or six digits, such as #4f46e5. The theme still uses ${value}.`;

      return;
    }

    error = onchange(hex);
  };

  const handlePicker = (event: Event & { currentTarget: HTMLInputElement }): void => {
    error = onchange(event.currentTarget.value);
  };

  const handleBlur = (): void => {
    editing = false;

    const hex = normalizeHex(text);
    if (hex !== null && hex !== value) onchange(hex);

    // An unreadable entry is discarded, so the box shows the color the theme actually uses.
    text = value;
    error = null;
  };
</script>

<div class="space-y-1.5">
  <label for={id} class={labelClasses}>{label}</label>
  <div class="flex items-center gap-2">
    <input
      type="color"
      {value}
      oninput={handlePicker}
      aria-label="{label} picker"
      class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 h-10 w-12 shrink-0 cursor-pointer rounded-md border border-slate-500 bg-white p-1 outline-none focus-visible:ring-2 dark:border-slate-500 dark:bg-slate-800"
    />
    <input
      {id}
      type="text"
      value={text}
      oninput={handleText}
      onfocus={() => (editing = true)}
      onblur={handleBlur}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      maxlength="9"
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      class="{fieldClasses} min-w-0 flex-1 font-mono tabular-nums"
    />
  </div>
  {#if error}
    <p id="{id}-error" class={errorClasses}>{error}</p>
  {:else if description}
    <p id="{id}-description" class={hintClasses}>{description}</p>
  {/if}
</div>
