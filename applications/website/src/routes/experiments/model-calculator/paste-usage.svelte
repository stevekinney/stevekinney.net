<script lang="ts">
  import Button from '$lib/components/button';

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

  let text = $state('');
  const id = $props.id();

  const read = async (): Promise<void> => {
    if (await onRead(text)) text = '';
  };
</script>

<div class="space-y-2">
  <label for="{id}-text" class="block text-sm font-semibold text-slate-900 dark:text-white">
    Or paste usage
  </label>
  <p id="{id}-hint" class="text-sm text-slate-600 dark:text-slate-300">
    Paste a session transcript, or the <code>usage</code> from an API response, such as
    <code>{'{"input_tokens": 1200, "output_tokens": 300}'}</code>. Several responses are added
    together. It is read in your browser and never sent anywhere.
  </p>
  <textarea
    id="{id}-text"
    rows="4"
    bind:value={text}
    {disabled}
    spellcheck="false"
    aria-describedby="{id}-hint"
    aria-invalid={error ? 'true' : undefined}
    class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 outline-none focus-visible:ring-2 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
  ></textarea>
  <Button variant="secondary" {disabled} onclick={read}>Read pasted text</Button>
  <p role="status" aria-live="polite" class="text-sm text-slate-600 dark:text-slate-300">
    {message ?? ''}
  </p>
  {#if error}
    <p role="alert" class="text-sm text-red-700 dark:text-red-400">{error}</p>
  {/if}
</div>
