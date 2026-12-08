<script lang="ts">
  import { FilePlus, FlaskConical, Upload } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  import Button from '$lib/components/button';
  import { merge } from '$merge';

  import { startingPointGroupLabel, startingPointLabels } from './starting-point';

  type Props = {
    /** What the page edits or reads, lower case and singular, such as `skill` or `readout`. */
    noun: string;
    /** Offers "Load the sample". Leave it out on a page with no sample. */
    onSample?: () => void;
    /** Offers "Start blank". Leave it out on a page that can't start empty. */
    onBlank?: () => void;
    /**
     * Offers "Use your own", for a page where the way to bring material is not a file drop zone,
     * such as a paste box. Have it move focus there. A page with a drop zone leaves this out,
     * because the zone is already open beside the buttons.
     */
    onOwn?: () => void;
    /** Disables every button, such as until the page has mounted and can handle a click. */
    disabled?: boolean;
    /** What the last choice did, from `startingPointMessage`. Announced politely. */
    message?: string | null;
    /** Extra buttons that belong with these, such as an undo or a reset. */
    children?: Snippet;
    class?: string;
  };

  const {
    noun,
    onSample,
    onBlank,
    onOwn,
    disabled = false,
    message = null,
    children,
    class: className = '',
  }: Props = $props();

  let group = $state<HTMLDivElement>();

  /**
   * Moves focus to the group of buttons, which is named and announces `message`. Call it when an
   * extra button leaves the page as it runs, such as an undo that is only offered after a load,
   * so focus has somewhere to go besides `<body>`.
   */
  export const focus = (): void => group?.focus();
</script>

<div class={merge('space-y-2', className)}>
  <div
    bind:this={group}
    role="group"
    aria-label={startingPointGroupLabel(noun)}
    tabindex="-1"
    class="flex flex-wrap gap-3"
  >
    {#if onSample}
      <Button variant="secondary" icon={FlaskConical} {disabled} onclick={onSample}>
        {startingPointLabels.sample}
      </Button>
    {/if}
    {#if onBlank}
      <Button variant="secondary" icon={FilePlus} {disabled} onclick={onBlank}>
        {startingPointLabels.blank}
      </Button>
    {/if}
    {#if onOwn}
      <Button variant="secondary" icon={Upload} {disabled} onclick={onOwn}>
        {startingPointLabels.own}
      </Button>
    {/if}
    {@render children?.()}
  </div>
  <p role="status" aria-live="polite" class="text-sm text-slate-600 dark:text-slate-300">
    {message ?? ''}
  </p>
</div>
