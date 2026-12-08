<script lang="ts">
  import { Redo2, Undo2 } from '@lucide/svelte';

  import Button from '$lib/components/button';
  import { merge } from '$merge';

  type Props = {
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    /** Disables both, such as until the page has mounted and can handle a click. */
    disabled?: boolean;
    class?: string;
  };

  const {
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    disabled = false,
    class: className = '',
  }: Props = $props();
</script>

<div role="group" aria-label="Undo and redo" class={merge('flex flex-wrap gap-3', className)}>
  <Button variant="secondary" icon={Undo2} disabled={disabled || !canUndo} onclick={onUndo}>
    Undo
  </Button>
  <Button variant="secondary" icon={Redo2} disabled={disabled || !canRedo} onclick={onRedo}>
    Redo
  </Button>
</div>
