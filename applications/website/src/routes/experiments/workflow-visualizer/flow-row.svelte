<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  type Props = {
    icon: Component<{ 'aria-hidden'?: 'true'; class?: string }>;
    line: number;
    /** What the step is, on the line its number sits beside. */
    title: Snippet;
    /** Anything under the title. */
    children?: Snippet;
    /** Marks the line number like a link, for a step that opens its line. */
    linked?: boolean;
  };

  const { icon: Icon, line, title, children, linked = false }: Props = $props();
</script>

<!-- Spans throughout, because an agent's row is inside a button. -->
<span class="row" class:linked>
  <Icon aria-hidden="true" class="row-icon" />
  <span class="row-title">{@render title()}</span>
  <span class="line-number"><span class="sr-only">Line </span>{line}</span>
  {#if children}<span class="row-body">{@render children()}</span>{/if}
</span>

<style>
  .row {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    column-gap: 12px;
    align-items: start;
    line-height: 24px;
  }

  .row :global(.row-icon) {
    width: 20px;
    height: 20px;
    margin-top: 2px;
  }

  .row-title,
  .row-body {
    grid-column: 2;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .linked :global(.row-icon) {
    color: var(--flow-accent);
  }

  .linked .line-number {
    --line-number-weight: 600;
    --line-number-color: var(--flow-accent);

    text-decoration: underline;
    text-underline-offset: 3px;
  }

  @container (max-width: 480px) {
    .row {
      grid-template-columns: 20px minmax(0, 1fr);
      column-gap: 9px;
    }

    .linked .row-body {
      grid-column: 1 / -1;
    }
  }
</style>
