<script lang="ts">
  import { onMount } from 'svelte';

  import type { CodeEditorLanguage, CodeEditorView } from './code-editor-view';

  type Props = {
    /** The source text. Bind it to follow edits. */
    value: string;
    language: CodeEditorLanguage;
    /** The id of the visible label that names the editor. */
    labelledBy: string;
    /** The id of the hint that describes the editor, if any. */
    describedBy?: string;
    placeholder?: string;
    /** Rows for the plain text area shown before the editor loads. */
    rows?: number;
  };

  let {
    value = $bindable(),
    language,
    labelledBy,
    describedBy,
    placeholder,
    rows = 16,
  }: Props = $props();

  let host: HTMLDivElement | undefined = $state();
  let textarea: HTMLTextAreaElement | undefined = $state();
  let view = $state.raw<CodeEditorView | null>(null);

  /** Selects a 1-based line and scrolls it into view, such as a diagram node's source line. */
  export const revealLine = (line: number): void => {
    if (view) {
      view.revealLine(line);
      return;
    }

    // Before CodeMirror loads, select the line in the plain text area.
    if (!textarea) return;
    const lines = value.split('\n');
    const index = Math.min(Math.max(1, line), lines.length) - 1;
    const start = lines.slice(0, index).reduce((sum, text) => sum + text.length + 1, 0);
    textarea.focus();
    textarea.setSelectionRange(start, start + (lines[index]?.length ?? 0));
  };

  onMount(() => {
    let cancelled = false;

    // CodeMirror is several hundred kilobytes, so it loads after the page is
    // interactive. Until then the text area below edits the same value.
    void import('./code-editor-view').then(({ createCodeEditorView }) => {
      if (cancelled || !host) return;

      view = createCodeEditorView({
        parent: host,
        value,
        language,
        labelledBy,
        describedBy,
        placeholder,
        onChange: (next) => {
          // The editor reports the text it was just given as well as the reader's typing. Only a
          // change the page doesn't already hold is an edit, so loading a file or the sample
          // doesn't run the page's edit handler.
          if (next !== value) value = next;
        },
      });
    });

    return () => {
      cancelled = true;
      view?.destroy();
    };
  });

  // A value set from outside, such as a loaded file, replaces the editor's text.
  $effect(() => {
    const next = value;
    if (view && view.getValue() !== next) view.setValue(next);
  });
</script>

<div class="code-editor overflow-hidden rounded-md border border-slate-500">
  {#if !view}
    <textarea
      bind:this={textarea}
      bind:value
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      {placeholder}
      {rows}
      spellcheck="false"
      class="block w-full resize-y bg-[var(--code-editor-background)] px-3 py-3 font-mono text-sm leading-relaxed text-[var(--code-editor-text)] outline-none"
    ></textarea>
  {/if}
  <div bind:this={host} class:hidden={!view}></div>
</div>

<style>
  .code-editor {
    --code-editor-background: var(--color-white);
    --code-editor-text: var(--color-slate-900);
    --code-editor-muted: var(--color-slate-600);
    --code-editor-heading: var(--color-slate-900);
    --code-editor-link: var(--color-blue-700);
    --code-editor-keyword: var(--color-sky-800);
    --code-editor-string: var(--color-rose-800);
    --code-editor-number: var(--color-amber-800);
    --code-editor-function: var(--color-blue-700);
    --code-editor-property: var(--color-teal-800);
    --code-editor-selection: var(--color-primary-200);
  }

  .code-editor:focus-within {
    outline: 2px solid var(--color-primary-600, #2563eb);
    outline-offset: 2px;
  }

  @media (prefers-color-scheme: dark) {
    .code-editor {
      --code-editor-background: var(--color-slate-800);
      --code-editor-text: var(--color-slate-100);
      --code-editor-muted: var(--color-slate-300);
      --code-editor-heading: var(--color-white);
      --code-editor-link: var(--color-blue-300);
      --code-editor-keyword: var(--color-sky-300);
      --code-editor-string: var(--color-rose-300);
      --code-editor-number: var(--color-amber-300);
      --code-editor-function: var(--color-blue-300);
      --code-editor-property: var(--color-teal-300);
      --code-editor-selection: var(--color-primary-800);
    }
  }
</style>
