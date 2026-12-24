<script lang="ts">
  import { Copy, Download } from '@lucide/svelte';
  import type { Snippet } from 'svelte';

  import Button from '$lib/components/button';

  import CodeText from './editor-fields/code-text.svelte';

  type Props = {
    fileName: string;
    path?: string;
    text: string | null;
    disabled?: boolean;
    lineCount?: number;
    previewTestId?: string;
    preview?: Snippet;
    copyStatus?: string | null;
    onDownload: () => void;
    onCopy: () => Promise<boolean>;
  };

  const {
    fileName,
    path = fileName,
    text,
    disabled = false,
    lineCount,
    previewTestId = 'export-preview',
    preview,
    copyStatus,
    onDownload,
    onCopy,
  }: Props = $props();

  let feedback = $state<{ fileName: string; copied: boolean } | null>(null);

  const copy = async (): Promise<void> => {
    const copiedFile = fileName;
    const copied = await onCopy();
    feedback = { fileName: copiedFile, copied };
  };
</script>

<div class="space-y-3">
  <div class="flex flex-wrap items-center gap-3">
    <Button
      icon={Download}
      class="max-w-full [overflow-wrap:anywhere]"
      {disabled}
      onclick={onDownload}
    >
      <!-- A long name would wrap the button on a phone, and the file's own heading shows it below. -->
      <span>Download <code class="max-sm:sr-only">{fileName}</code></span>
    </Button>
    <Button variant="secondary" icon={Copy} {disabled} onclick={copy}>Copy</Button>
    <p
      role="status"
      data-testid="copy-status"
      class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300"
    >
      {#if copyStatus !== undefined}
        <CodeText text={copyStatus ?? ''} />
      {:else if feedback?.fileName === fileName}
        {#if feedback.copied}
          Copied <code>{feedback.fileName}</code>.
        {:else}
          Couldn’t reach the clipboard. Select the text below and copy it instead.
        {/if}
      {/if}
    </p>
  </div>

  {#if text !== null}
    <div class="overflow-hidden rounded-md border border-slate-500 bg-slate-50 dark:bg-slate-900">
      <p
        class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 bg-slate-200 px-4 py-2 text-base dark:bg-slate-800"
      >
        <span
          class="font-mono font-semibold [overflow-wrap:anywhere] text-slate-900 dark:text-white"
        >
          {path}
        </span>
        {#if lineCount !== undefined}
          <span class="text-slate-600 tabular-nums dark:text-slate-300">
            {lineCount.toLocaleString('en-US')}
            {lineCount === 1 ? 'line' : 'lines'}
          </span>
        {/if}
      </p>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        role="region"
        tabindex="0"
        aria-label="Preview of {path}"
        class="focus-visible:outline-primary-600 relative max-h-80 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 sm:max-h-[36rem]"
      >
        <pre
          data-testid={previewTestId}
          class="p-4 font-mono text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-slate-800 dark:text-slate-100">{#if preview}{@render preview()}{:else}{text}{/if}</pre>
      </div>
    </div>
  {/if}
</div>
