<script lang="ts">
  import PasteBox from '$lib/experiments/paste-box.svelte';

  type Props = {
    /** Reads the pasted text. Resolves to true when it found usage, and the box then empties. */
    onRead: (text: string) => Promise<boolean>;
    /** What the last paste found, announced politely. */
    message: string | null;
    /** The reason the last paste could not be read. */
    error: string | null;
    disabled?: boolean;
  };

  const { onRead, message, error, disabled = false }: Props = $props();
</script>

<PasteBox
  label="Or paste usage"
  action="Read pasted text"
  rows={4}
  onSubmit={onRead}
  {message}
  {error}
  {disabled}
>
  {#snippet help()}
    Paste a session transcript, or the <code>usage</code> from an API response, such as
    <code>{'{"input_tokens": 1200, "output_tokens": 300}'}</code>. Several responses are added
    together.
  {/snippet}
</PasteBox>
