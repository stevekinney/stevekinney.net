<!--
  The one paste box the experiments share: a label, the box, what may go in it, and one button.
  Every page lays it out in this order and says the same sentence about privacy, so a visitor who
  has used one knows the rest. The button stays enabled on an empty box and the page says what is
  missing, because a greyed-out button reads as broken.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  import Button from '$lib/components/button';
  import { merge } from '$merge';

  import CodeText from './editor-fields/code-text.svelte';
  import { PASTE_PRIVACY_NOTE } from './privacy-note';

  type Props = {
    /** The visible label, such as "Or paste usage". */
    label: string;
    /** What the button does with the text, such as "Read pasted text". */
    action: string;
    /** Reads the text. Returning true, or resolving to it, empties the box. */
    onSubmit: (text: string) => boolean | Promise<boolean>;
    /** What may be pasted. Sits under the box, before the privacy sentence. */
    help: Snippet;
    /** What the last paste did, announced politely. */
    message?: string | null;
    /** Why the last paste could not be read. Code is marked with backticks. */
    error?: string | null;
    /** True until the page has hydrated, and while a paste is being read. */
    disabled?: boolean;
    rows?: number;
    placeholder?: string;
    /** A fixed id for the box, when a page links or moves focus to it. */
    id?: string;
    class?: string;
  };

  const generatedId = $props.id();

  const {
    label,
    action,
    onSubmit,
    help,
    message = null,
    error = null,
    disabled = false,
    rows = 5,
    placeholder,
    id = `${generatedId}-text`,
    class: className = '',
  }: Props = $props();

  let text = $state('');

  // A slow read can finish after the person has typed or pasted something else, so only the text
  // that was read is cleared.
  const submit = async (): Promise<void> => {
    const submitted = text;
    if ((await onSubmit(submitted)) && text === submitted) text = '';
  };
</script>

<div class={merge('space-y-2', className)}>
  <label for={id} class="block text-sm font-semibold text-slate-900 dark:text-white">
    {label}
  </label>
  <textarea
    {id}
    {rows}
    {placeholder}
    bind:value={text}
    spellcheck="false"
    autocomplete="off"
    aria-describedby="{id}-help"
    aria-invalid={error ? 'true' : undefined}
    class="focus-visible:ring-primary-600 dark:focus-visible:ring-primary-400 block w-full resize-y rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-base text-slate-900 outline-none focus-visible:ring-2 sm:text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-white"
  ></textarea>
  <p id="{id}-help" class="text-sm text-slate-600 dark:text-slate-300">
    {@render help()}
    {PASTE_PRIVACY_NOTE}
  </p>
  <Button variant="secondary" {disabled} onclick={submit}>{action}</Button>
  <!-- Always in the accessibility tree, so the first message is announced. While it is empty it
       takes no room, or its gap would push the error away from the button. -->
  <p
    role="status"
    aria-live="polite"
    data-testid="paste-message"
    class={message ? 'text-sm text-slate-600 dark:text-slate-300' : 'sr-only'}
  >
    {message ?? ''}
  </p>
  {#if error}
    <p
      role="alert"
      data-testid="paste-error"
      class="text-sm [overflow-wrap:anywhere] text-red-700 dark:text-red-400"
    >
      <CodeText text={error} />
    </p>
  {/if}
</div>
