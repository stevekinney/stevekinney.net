<script lang="ts">
  import { Copy, Download } from '@lucide/svelte';

  import Button from '$lib/components/button';

  import CodeText from './code-text.svelte';
  import { countLines } from './display';
  import {
    bodyClasses,
    fieldClasses,
    headingClasses,
    labelClasses,
    measureClasses,
  } from './field-styles';
  import type { OutputFile, OutputFileId } from './output-files';
  import type { StylesheetOptions } from './stylesheet';

  type Props = {
    files: OutputFile[];
    selectedId: OutputFileId;
    stylesheetOptions: Required<StylesheetOptions>;
    copyStatus: string | null;
    onselect: (id: OutputFileId) => void;
    onoptions: (options: Required<StylesheetOptions>) => void;
    oncopy: (id: OutputFileId) => Promise<boolean>;
    ondownload: (id: OutputFileId) => void;
  };

  const {
    files,
    selectedId,
    stylesheetOptions,
    copyStatus,
    onselect,
    onoptions,
    oncopy,
    ondownload,
  }: Props = $props();

  const selected = $derived(files.find((file) => file.id === selectedId) ?? files[0]);
  const lineCount = $derived(countLines(selected.content));
</script>

<section aria-labelledby="output-heading" class="space-y-4">
  <div class="space-y-1">
    <h2 id="output-heading" class={headingClasses}>Files</h2>
    <p class={bodyClasses}>
      The stylesheet is for Tailwind and shadcn. The token files follow the Design Tokens Community
      Group format, 2025.10. The combined file is the same tokens in one document, for pasting into
      an agent’s context. Each file downloads on its own.
    </p>
  </div>

  <div class="max-w-xl space-y-1.5">
    <label for="output-file" class={labelClasses}>File</label>
    <select
      id="output-file"
      class="{fieldClasses} w-full"
      value={selectedId}
      onchange={(event) => onselect(event.currentTarget.value as OutputFileId)}
    >
      {#each files as file (file.id)}
        <option value={file.id}>{file.label}</option>
      {/each}
    </select>
  </div>

  <p
    class="{measureClasses} text-sm text-slate-700 dark:text-slate-200"
    data-testid="file-destination"
  >
    <strong>Where it goes:</strong>
    <CodeText text={selected.destination} />
  </p>

  {#if selected.id === 'stylesheet'}
    <div class="space-y-2">
      <label
        class="flex cursor-pointer items-start gap-3 py-0.5 text-sm text-slate-800 dark:text-slate-100"
      >
        <input
          type="checkbox"
          checked={stylesheetOptions.overrideNeutral}
          onchange={(event) =>
            onoptions({ ...stylesheetOptions, overrideNeutral: event.currentTarget.checked })}
          class="focus-visible:outline-primary-600 accent-primary-600 dark:accent-primary-400 mt-0.5 size-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span>Replace Tailwind’s neutral scale with the tinted one</span>
      </label>
      <label
        class="flex cursor-pointer items-start gap-3 py-0.5 text-sm text-slate-800 dark:text-slate-100"
      >
        <input
          type="checkbox"
          checked={stylesheetOptions.includeNamedPalette}
          onchange={(event) =>
            onoptions({ ...stylesheetOptions, includeNamedPalette: event.currentTarget.checked })}
          class="focus-visible:outline-primary-600 accent-primary-600 dark:accent-primary-400 mt-0.5 size-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span>
          Include the semantic scales and the common colors. This changes every <code
            >bg-red-500</code
          >
          and its siblings in the app.
        </span>
      </label>
    </div>
  {/if}

  <div class="flex flex-wrap items-center gap-3">
    <Button icon={Download} class="max-w-full" onclick={() => ondownload(selected.id)}>
      <span class="[overflow-wrap:anywhere]">Download {selected.fileName}</span>
    </Button>
    <Button variant="secondary" icon={Copy} onclick={() => oncopy(selected.id)}>Copy</Button>
    <p
      role="status"
      class="text-sm [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300"
      data-testid="copy-status"
    >
      {copyStatus ?? ''}
    </p>
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    role="region"
    tabindex="0"
    aria-label="Contents of {selected.fileName}, {lineCount} lines"
    class="focus-visible:outline-primary-600 relative max-h-[36rem] overflow-auto rounded-md border border-slate-300 bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-slate-600 dark:bg-slate-900"
  >
    <pre
      data-testid="file-contents"
      class="p-4 font-mono text-sm text-slate-800 dark:text-slate-100">{selected.content}</pre>
  </div>
</section>
