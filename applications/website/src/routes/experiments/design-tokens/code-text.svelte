<script lang="ts">
  type Props = { text: string };

  const { text }: Props = $props();

  // Text between backticks is code, as in Markdown.
  const parts = $derived(text.split('`'));
</script>

{#each parts as part, index (index)}{#if index % 2 === 1}<code>{part}</code
    >{:else}{part}{/if}{/each}
