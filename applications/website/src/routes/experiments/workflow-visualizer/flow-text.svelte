<script lang="ts">
  import { textParts } from './workflow-model';

  type Props = {
    /** A prompt, label, or log message whose `${…}` placeholders are drawn as code. */
    text: string;
  };

  const { text }: Props = $props();

  const parts = $derived(
    textParts(text).map((part) =>
      part.placeholder ? { ...part, text: part.text.slice(2, -1).trim() } : part,
    ),
  );
</script>

{#each parts as part, index (index)}{#if part.placeholder}<code class:short={part.text.length < 24}
      >{part.text}</code
    >{:else}{part.text}{/if}{/each}

<style>
  code {
    padding: 1px 4px;
    font-size: 0.875em;
    font-weight: 400;
    color: var(--color-primary-800);
    overflow-wrap: anywhere;
    background: var(--color-primary-100);
    box-decoration-break: clone;
  }

  /* A short name stays on one line; anything longer breaks where it can. */
  .short {
    white-space: nowrap;
  }

  @media (prefers-color-scheme: dark) {
    code {
      color: var(--color-primary-200);
      background: var(--color-primary-950);
    }
  }
</style>
