<script lang="ts">
  import { Copy, Download } from '@lucide/svelte';
  import { createHighlighterCoreSync } from 'shiki/core';
  import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
  import css from 'shiki/langs/css.mjs';
  import json from 'shiki/langs/json.mjs';
  import githubLightHighContrast from 'shiki/themes/github-light-high-contrast.mjs';
  import nightOwl from 'shiki/themes/night-owl.mjs';
  import type { ThemedTokenWithVariants } from 'shiki/types';

  import Button from '$lib/components/button';
  import Disclosure from '$lib/experiments/disclosure.svelte';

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
  import type { OutputFile, OutputFileId, SetupPromptTarget } from './output-files';
  import type { StylesheetOptions } from './stylesheet';

  type Props = {
    files: OutputFile[];
    selectedId: OutputFileId;
    stylesheetOptions: Required<StylesheetOptions>;
    copyStatus: string | null;
    onselect: (id: OutputFileId) => void;
    onoptions: (options: Required<StylesheetOptions>) => void;
    oncopy: (id: OutputFileId) => Promise<boolean>;
    oncopysetup: (target: SetupPromptTarget) => Promise<void>;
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
    oncopysetup,
    ondownload,
  }: Props = $props();

  const selected = $derived(files.find((file) => file.id === selectedId) ?? files[0]);
  const lineCount = $derived(countLines(selected.content));

  const highlighter = createHighlighterCoreSync({
    engine: createJavaScriptRegexEngine(),
    langs: [css, json],
    themes: [githubLightHighContrast, nightOwl],
  });
  let highlighted = $state.raw<{ file: OutputFile; lines: ThemedTokenWithVariants[][] }>();

  $effect(() => {
    const file = selected;
    // Keep the text current while the picker is moving and color it when the edits settle.
    const timer = setTimeout(() => {
      highlighted = {
        file,
        lines: highlighter.codeToTokensWithThemes(file.content, {
          lang: file.id === 'stylesheet' ? 'css' : 'json',
          themes: { light: 'github-light-high-contrast', dark: 'night-owl' },
          // Night Owl's muted comments need a lighter color against this panel's dark surface.
          colorReplacements: { 'night-owl': { '#637777': '#94a3b8' } },
        }),
      };
    }, 150);
    return () => clearTimeout(timer);
  });
</script>

<section aria-labelledby="output-heading" class="space-y-4">
  <div class="space-y-1">
    <h2 id="output-heading" class={headingClasses}>Files</h2>
    <p class={bodyClasses}>
      A stylesheet for Tailwind and shadcn, token files in the Design Tokens Community Group format
      (2025.10), and one combined file for pasting into an agent’s context.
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

  <div class="flex flex-wrap items-center gap-3">
    <Button icon={Download} class="max-w-full" onclick={() => ondownload(selected.id)}>
      <span class="[overflow-wrap:anywhere]">Download {selected.fileName}</span>
    </Button>
    <Button variant="secondary" icon={Copy} onclick={() => oncopy(selected.id)}>Copy</Button>
  </div>

  <Disclosure summary="Setup prompts">
    <div class="space-y-3">
      <p class={hintClasses}>Paste a prompt into a coding assistant with access to your project.</p>
      <div class="flex flex-wrap gap-3">
        <Button variant="secondary" icon={Copy} onclick={() => oncopysetup('tailwind')}>
          Copy Tailwind and shadcn/ui prompt
        </Button>
        <Button variant="secondary" icon={Copy} onclick={() => oncopysetup('tokens')}>
          Copy design tokens prompt
        </Button>
      </div>
    </div>
  </Disclosure>
  <p
    role="status"
    class="text-sm [overflow-wrap:anywhere] text-slate-600 empty:sr-only dark:text-slate-300"
    data-testid="copy-status"
  >
    {copyStatus ?? ''}
  </p>

  <!-- The file sits in a titled panel, so its name and length show before any scrolling. On a
       phone the panel is shorter, to leave room to scroll the page past it. -->
  <div
    class="overflow-hidden rounded-md border border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-900"
  >
    <p
      class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-300 bg-slate-100 px-4 py-2 text-sm dark:border-slate-600 dark:bg-slate-800"
    >
      <span class="font-mono font-semibold [overflow-wrap:anywhere] text-slate-900 dark:text-white">
        {selected.fileName}
      </span>
      <span class="text-slate-600 tabular-nums dark:text-slate-300">
        {lineCount.toLocaleString('en-US')}
        {lineCount === 1 ? 'line' : 'lines'}
      </span>
    </p>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      role="region"
      tabindex="0"
      aria-label="Contents of {selected.fileName}, {lineCount} lines"
      class="focus-visible:outline-primary-600 relative max-h-80 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 sm:max-h-[36rem]"
    >
      <pre
        data-testid="file-contents"
        class="p-4 font-mono text-sm text-slate-800 dark:text-slate-100"><code
          >{#if highlighted?.file === selected}{#each highlighted.lines as line, index (index)}{index ===
              0
                ? ''
                : '\n'}{#each line as token (token.offset)}<span
                  style:--syntax-light={token.variants.light.color}
                  style:--syntax-dark={token.variants.dark.color}>{token.content}</span
                >{/each}{/each}{:else}{selected.content}{/if}</code
        ></pre>
    </div>
  </div>
</section>

<style>
  code span {
    color: var(--syntax-light, inherit);
  }

  @media (prefers-color-scheme: dark) {
    code span {
      color: var(--syntax-dark, inherit);
    }
  }
</style>
