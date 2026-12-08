<script lang="ts">
  import Button from '$lib/components/button';

  import ColorField from './color-field.svelte';
  import type { ExtraColorConfiguration } from './configuration';
  import { labelClasses } from './field-styles';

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
    <!-- Drawn as a switch because it is one: a track with a thumb that slides, not a checkbox. The
         border keeps the track 3:1 against the page when it is off. -->
    <input
      id="{id}-switch"
      type="checkbox"
      role="switch"
      checked={on}
      onchange={toggle}
      class="focus-visible:outline-primary-600 dark:focus-visible:outline-primary-400 checked:border-primary-600 checked:bg-primary-600 dark:checked:border-primary-500 dark:checked:bg-primary-500 relative h-6 w-11 flex-none cursor-pointer appearance-none rounded-full border border-slate-500 bg-slate-200 transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-[1.125rem] before:rounded-full before:bg-white before:shadow-sm before:transition-transform checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none motion-reduce:before:transition-none dark:border-slate-400 dark:bg-slate-700"
    />
    <span class={labelClasses}>{label}</span>
  </label>

  {#if on && hex}
    <ColorField
      {id}
      label="{label} hex"
      value={hex}
      description={extra.mode === 'derived'
        ? 'From the brand and the harmony. Pick a color to set it by hand.'
        : undefined}
      onchange={(next) => onchange({ mode: 'hand-picked', color: next })}
    />
    {#if extra.mode === 'hand-picked'}
      <Button variant="secondary" size="small" onclick={() => onchange({ mode: 'derived' })}>
        Use the harmony color
      </Button>
    {/if}
  {/if}
</div>
