<script lang="ts">
  import Button from '$lib/components/button';

  import ColorField from './color-field.svelte';
  import type { ExtraColorConfiguration } from './configuration';
  import { bodyClasses, labelClasses } from './field-styles';

  type Props = {
    id: string;
    /** The name the switch and the color box share, such as "Second brand color". */
    label: string;
    extra: ExtraColorConfiguration;
    /** The color the theme uses now, or null when the color is off. */
    hex: string | null;
    onchange: (next: ExtraColorConfiguration) => string | null;
  };

  const { id, label, extra, hex, onchange }: Props = $props();

  const on = $derived(extra.mode !== 'off');

  const toggle = (event: Event & { currentTarget: HTMLInputElement }): void => {
    onchange(event.currentTarget.checked ? { mode: 'derived' } : { mode: 'off' });
  };
</script>

<div class="space-y-3">
  <label for="{id}-switch" class="flex min-h-6 cursor-pointer items-center gap-3">
    <input
      id="{id}-switch"
      type="checkbox"
      role="switch"
      checked={on}
      onchange={toggle}
      class="focus-visible:outline-primary-600 dark:focus-visible:outline-primary-400 accent-primary-600 dark:accent-primary-400 size-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
    />
    <span class={labelClasses}>{label}</span>
  </label>

  {#if on && hex}
    <ColorField
      {id}
      label="{label} hex"
      value={hex}
      description={extra.mode === 'derived'
        ? 'Derived from the brand and the harmony. Pick a color to set it by hand.'
        : 'Picked by hand.'}
      onchange={(next) => onchange({ mode: 'hand-picked', color: next })}
    />
    {#if extra.mode === 'hand-picked'}
      <Button variant="secondary" size="small" onclick={() => onchange({ mode: 'derived' })}>
        Use the harmony color
      </Button>
    {/if}
  {:else}
    <p class={bodyClasses}>
      Off. There is no scale, and the chart colors fill in from the common colors.
    </p>
  {/if}
</div>
