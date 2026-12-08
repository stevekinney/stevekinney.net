<script lang="ts">
  import ExportBlock from '$lib/experiments/export-block.svelte';

  import CodeText from './code-text.svelte';
  import { countLines } from './display';
  import {
    bodyClasses,
    fieldClasses,
    headingClasses,
    hintClasses,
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
      A stylesheet for Tailwind and shadcn, token files in the Design Tokens Community Group format
      (2025.10), and a short implementation brief for an agent.
    </p>
  </div>

  <div class="space-y-1.5">
    <label for="output-file" class={labelClasses}>Choose a file</label>
    <select
      id="output-file"
      class="{fieldClasses} block max-w-full"
      value={selectedId}
      onchange={(event) => onselect(event.currentTarget.value as OutputFileId)}
    >
      {#each files as file (file.id)}
        <option value={file.id}>{file.label}</option>
      {/each}
    </select>
  </div>

  <p
    class="{measureClasses} text-base text-slate-700 dark:text-slate-200"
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
          class="focus-visible:outline-primary-600 accent-primary-600 mt-0.5 size-4 flex-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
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
          class="focus-visible:outline-primary-600 accent-primary-600 mt-0.5 size-4 flex-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span>
          Include the semantic scales and the common colors. This changes every <code
            >bg-red-500</code
          >
          and its siblings in the app.
        </span>
      </label>
      <!-- The one change this file makes that no option here turns off, so it is said where the
           file is chosen and not left in the generator's notes. -->
      <p class="{measureClasses} {hintClasses}">
        Its type scale also replaces the size and line height of every Tailwind <code>text-*</code>
        utility. Delete that block from the file to keep Tailwind’s sizes.
      </p>
    </div>
  {/if}

  <ExportBlock
    fileName={selected.fileName}
    text={selected.content}
    {lineCount}
    {copyStatus}
    previewTestId="file-contents"
    onDownload={() => ondownload(selected.id)}
    onCopy={() => oncopy(selected.id)}
  />
</section>
