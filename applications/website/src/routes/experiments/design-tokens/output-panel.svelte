<script lang="ts">
  import { Copy } from '@lucide/svelte';
  import { createHighlighterCoreSync } from 'shiki/core';
  import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
  import css from 'shiki/langs/css.mjs';
  import json from 'shiki/langs/json.mjs';
  import githubLightHighContrast from 'shiki/themes/github-light-high-contrast.mjs';
  import nightOwl from 'shiki/themes/night-owl.mjs';
  import type { ThemedTokenWithVariants } from 'shiki/types';

  import Button from '$lib/components/button';
  import Disclosure from '$lib/experiments/disclosure.svelte';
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
    if (file.id === 'brief') return;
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
      A stylesheet for <code>Tailwind</code> and <code>shadcn</code>, token files in the Design
      Tokens Community Group format (2025.10), and a short implementation brief for an agent.
    </p>
  </div>

  <div class="space-y-1.5">
    <label for="output-file" class={labelClasses}>Choose a file</label>
    <select
      id="output-file"
      class="{fieldClasses} block max-w-full font-mono"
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
        <span>Replace <code>Tailwind</code>’s neutral scale with the tinted one</span>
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
        Its type scale also replaces the size and line height of every <code>Tailwind</code>
        <code>text-*</code>
        utility. Delete that block from the file to keep <code>Tailwind</code>’s sizes.
      </p>
    </div>
  {/if}

  <Disclosure summary="Setup prompts">
    <div class="space-y-3">
      <p class={hintClasses}>Paste a prompt into a coding assistant with access to your project.</p>
      <div class="flex flex-wrap gap-3">
        <Button variant="secondary" icon={Copy} onclick={() => oncopysetup('tailwind')}>
          <span>Copy <code>Tailwind</code> and <code>shadcn/ui</code> prompt</span>
        </Button>
        <Button variant="secondary" icon={Copy} onclick={() => oncopysetup('tokens')}>
          Copy design tokens prompt
        </Button>
      </div>
    </div>
  </Disclosure>

  <ExportBlock
    fileName={selected.fileName}
    text={selected.content}
    {lineCount}
    {copyStatus}
    previewTestId="file-contents"
    onDownload={() => ondownload(selected.id)}
    onCopy={() => oncopy(selected.id)}
  >
    {#snippet preview()}
      <code
        >{#if highlighted?.file === selected}{#each highlighted.lines as line, index (index)}{index ===
            0
              ? ''
              : '\n'}{#each line as token (token.offset)}<span
                style:--syntax-light={token.variants.light.color}
                style:--syntax-dark={token.variants.dark.color}>{token.content}</span
              >{/each}{/each}{:else}{selected.content}{/if}</code
      >
    {/snippet}
  </ExportBlock>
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
