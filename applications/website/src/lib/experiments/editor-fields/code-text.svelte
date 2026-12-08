<script lang="ts">
  type Props = {
    /** Prose that marks keys, values, tool names, paths, and commands with backticks. */
    text: string;
  };

  const { text }: Props = $props();

  const parts = $derived(text.split('`'));

  /**
   * A short name such as `danger-full-access` moves to the next line whole: a browser may break a
   * line after any hyphen, which split it mid-name. It still wraps inside itself when it is wider
   * than its whole column. A long path or a phrase with spaces stays in the line and breaks
   * wherever it has to.
   */
  const codeClasses = (code: string): string =>
    code.length <= 32 && !/\s/.test(code)
      ? 'inline-block max-w-full font-mono text-[0.9em] [overflow-wrap:anywhere]'
      : 'font-mono text-[0.9em] [overflow-wrap:anywhere]';
</script>

{#each parts as part, index (index)}{#if index % 2 === 1}<code class={codeClasses(part)}
      >{part}</code
    >{:else}{part}{/if}{/each}
