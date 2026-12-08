<script lang="ts">
  import { onMount, tick } from 'svelte';

  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import SEO from '$lib/components/seo.svelte';
  import { copyText } from '$lib/experiments/copy-text';
  import { downloadText } from '$lib/experiments/download-text';
  import LazySection from '$lib/experiments/lazy-section.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import Button from '$lib/components/button';
  import { url } from '$lib/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import { bodyClasses, errorClasses, fieldClasses } from './field-styles';
  import ControlsPanel from './controls-panel.svelte';
  import { defaultConfiguration } from './configuration';
  import type { Configuration, SemanticColorName } from './configuration';
  import type { ConfigurationActions } from './configuration-actions';
  import { summarizeContrast, themeAnnouncement } from './display';
  import { experiment } from './experiment';
  import { generateTheme, safeGenerateTheme } from './generate-theme';
  import type { Theme } from './generate-theme';
  import { buildOutputFiles } from './output-files';
  import type { OutputFileId } from './output-files';
  import Preview from './preview.svelte';
  import type { ThemeMode } from './roles';
  import type { StylesheetOptions } from './stylesheet';
  import { applyThemeInput, describeThemeInput, parseThemeInput } from './theme-input';
  import { themeVerdict } from './theme-verdict';
  import { configurationFromSearch, mergeSearch } from './url-state';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/design-tokens` },
  ]);

  const initialTheme = generateTheme(defaultConfiguration);

  // The last good theme. A change that cannot be applied leaves both of these as they were.
  let configuration = $state.raw<Configuration>(initialTheme.configuration);
  let theme = $state.raw<Theme>(initialTheme);
  let previewMode = $state<ThemeMode>('light');
  let selectedFileId = $state<OutputFileId>('stylesheet');
  let stylesheetOptions = $state<Required<StylesheetOptions>>({
    overrideNeutral: true,
    includeNamedPalette: false,
  });
  let copyStatus = $state<string | null>(null);
  let linkNotice = $state<string | null>(null);
  let announcement = $state('');
  let startingMessage = $state<string | null>(null);
  let pasteText = $state('');
  let pasteResult = $state<{ ok: boolean; message: string } | null>(null);
  let pasteField = $state<HTMLTextAreaElement | null>(null);
  // Set once the address has been read, so a prerendered page never writes to it first.
  let ready = $state(false);

  const files = $derived(buildOutputFiles(theme, stylesheetOptions));
  const verdict = $derived(themeVerdict(theme));

  /** Drops the `fonts.sans:` path zod puts in front of a message, which a field does not need. */
  const readable = (message: string): string => message.replace(/^[\w.-]+: /, '');

  /**
   * The one way a theme changes. It validates and generates before it assigns anything, so a bad
   * value never replaces the last good theme.
   */
  const commit = (candidate: unknown): string | null => {
    const result = safeGenerateTheme(candidate);
    if (!result.success) return readable(result.message);

    configuration = result.theme.configuration;
    theme = result.theme;
    linkNotice = null;

    return null;
  };

  const setSemanticOverride = (name: SemanticColorName, hex: string | null): string | null => {
    const overrides = { ...configuration.semanticOverrides };
    if (hex === null) delete overrides[name];
    else overrides[name] = hex;

    return commit({ ...configuration, semanticOverrides: overrides });
  };

  const actions: ConfigurationActions = {
    setBrand: (hex) => commit({ ...configuration, brand: hex }),
    setHarmony: (harmony) => commit({ ...configuration, harmony }),
    setExtraColor: (which, next) => commit({ ...configuration, [which]: next }),
    setSemanticOverride,
    setNeutralTint: (value) => commit({ ...configuration, neutralTint: value }),
    setRadius: (value) => commit({ ...configuration, radius: value }),
    setFont: (role, value) =>
      commit({ ...configuration, fonts: { ...configuration.fonts, [role]: value } }),
    setTypeBaseSize: (value) =>
      commit({ ...configuration, typeScale: { ...configuration.typeScale, baseSize: value } }),
    setTypeRatio: (value) =>
      commit({ ...configuration, typeScale: { ...configuration.typeScale, ratio: value } }),
    setSpacing: (value) => commit({ ...configuration, spacing: value }),
    reset: () => {
      commit(defaultConfiguration);
      announcement = 'Reset to the default theme.';
    },
  };

  /**
   * Reads pasted CSS variables or hex colors and applies them over the current theme. Returns a
   * sentence when it cannot, and leaves the theme as it was.
   */
  const applyPastedTheme = (text: string): string | null => {
    const parsed = parseThemeInput(text);
    if (!parsed.ok) return parsed.message;

    const error = commit(applyThemeInput(configuration, parsed.patch));
    if (error) return error;

    announcement = describeThemeInput(parsed.found);

    return null;
  };

  const usePaste = (): void => {
    const error = applyPastedTheme(pasteText);
    pasteResult = error ? { ok: false, message: error } : { ok: true, message: announcement };
    startingMessage = null;
  };

  const loadSample = (): void => {
    actions.reset();
    pasteResult = null;
    startingMessage = startingPointMessage('sample', 'theme');
  };

  const focusPaste = (): void => {
    startingMessage = startingPointMessage('own', 'theme');
    pasteField?.focus();
  };

  const setPreviewMode = (mode: ThemeMode): void => {
    previewMode = mode;
  };

  const selectFile = (id: OutputFileId): void => {
    selectedFileId = id;
    copyStatus = null;
  };

  const setStylesheetOptions = (options: Required<StylesheetOptions>): void => {
    stylesheetOptions = options;
  };

  const copyFile = async (id: OutputFileId): Promise<boolean> => {
    const file = files.find((entry) => entry.id === id);
    if (!file) return false;

    const copied = await copyText(file.content);
    copyStatus = copied
      ? `Copied ${file.fileName}.`
      : 'Couldn’t copy. Select the text below and copy it instead.';

    return copied;
  };

  const downloadFile = (id: OutputFileId): void => {
    const file = files.find((entry) => entry.id === id);
    if (!file) return;

    downloadText(file.fileName, file.content, file.mimeType);
    copyStatus = `Downloaded ${file.fileName}.`;
  };

  onMount(() => {
    // The page is prerendered, so the address can only be read here.
    const fromLink = configurationFromSearch(location.search);
    if (fromLink.recognized) {
      commit(fromLink.configuration);
      linkNotice = fromLink.notice;
    }
    ready = true;
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('design-tokens', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        configuration: () => configuration,
        theme: () => theme,
        files: () => files,
        previewMode: () => previewMode,
        stylesheetOptions: () => $state.snapshot(stylesheetOptions),
        commit,
        applyPastedTheme,
        reset: actions.reset,
        setPreviewMode,
        setStylesheetOptions,
        settled: tick,
      });
    }),
  );

  // Keep the address in step with the settings, a moment after the last change.
  $effect(() => {
    if (!ready) return;

    const search = mergeSearch(location.search, configuration);
    const timer = setTimeout(() => {
      if (search !== location.search)
        replaceState(`${location.pathname}${search}${location.hash}`, page.state);
    }, 250);

    return () => clearTimeout(timer);
  });

  // Say what a change did to the contrast, after the changes stop. Loading the page is not one.
  let announcedOnce = false;
  $effect(() => {
    if (!ready) return;

    const message = themeAnnouncement(summarizeContrast(theme.contrast[previewMode]), previewMode);
    if (!announcedOnce) {
      announcedOnce = true;

      return;
    }

    const timer = setTimeout(() => {
      announcement = message;
    }, 800);

    return () => clearTimeout(timer);
  });
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<div class="space-y-12">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
      Design Token Generator
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Pick a brand color and get a starter set of design tokens for an app built with React Router
      8, Tailwind CSS 4.3, and shadcn/ui (the base-nova style, with the neutral base color and CSS
      variables). You get a live preview, every color scale, a contrast report, a stylesheet for
      <code>app.css</code>, and token files in the Design Tokens Community Group format.
    </p>
  </header>

  <section aria-labelledby="own-theme-heading" class="max-w-3xl space-y-3">
    <h2 id="own-theme-heading" class="text-xl font-bold text-slate-900 dark:text-white">
      Start from your own colors
    </h2>
    <StartingPoint
      noun="theme"
      onSample={loadSample}
      onOwn={focusPaste}
      disabled={!ready}
      message={startingMessage}
    />
    <div class="space-y-1.5">
      <label
        for="paste-theme"
        class="block text-sm font-semibold text-slate-700 dark:text-slate-200"
      >
        Paste a :root block or a list of hex colors
      </label>
      <textarea
        id="paste-theme"
        bind:this={pasteField}
        bind:value={pasteText}
        rows="4"
        spellcheck="false"
        aria-describedby="paste-theme-help"
        aria-invalid={pasteResult && !pasteResult.ok ? 'true' : undefined}
        placeholder={':root {\n  --primary: oklch(0.205 0 0);\n  --radius: 0.5rem;\n}'}
        class="{fieldClasses} w-full font-mono text-sm"></textarea>
      <p id="paste-theme-help" class={bodyClasses}>
        From a :root block it reads --primary as the brand color, plus --destructive and --radius.
        From a list of hex colors, the first is the brand color and the next two become the second
        and third. Nothing leaves this page.
      </p>
    </div>
    <Button variant="secondary" disabled={!ready || pasteText.trim() === ''} onclick={usePaste}>
      Apply to the theme
    </Button>
    <p
      role="status"
      aria-live="polite"
      data-testid="paste-result"
      class={pasteResult && !pasteResult.ok ? errorClasses : bodyClasses}
    >
      {pasteResult?.message ?? ''}
    </p>
  </section>

  <VerdictPanel {verdict} label="Contrast verdict" testId="verdict" />

  {#if linkNotice}
    <p
      role="status"
      data-testid="link-notice"
      class="max-w-3xl rounded-md border border-amber-600 bg-amber-50 p-3 text-sm text-slate-900 dark:border-amber-400 dark:bg-slate-800 dark:text-white"
    >
      {linkNotice}
    </p>
  {/if}

  <div class="grid items-start gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
    <ControlsPanel {configuration} {theme} {actions} />

    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      role="region"
      tabindex="0"
      aria-label="Preview"
      class="focus-visible:outline-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
    >
      <Preview {theme} mode={previewMode} onmodechange={setPreviewMode} />
    </div>
  </div>

  <!-- Everything below the preview loads after the page is interactive, to keep the first chunk small. -->
  <LazySection load={() => import('./scales-section.svelte')} props={{ theme }} name="the scales" />

  <LazySection
    load={() => import('./contrast-report.svelte')}
    props={{ theme, mode: previewMode }}
    name="the contrast report"
  />

  <LazySection
    load={() => import('./output-panel.svelte')}
    props={{
      files,
      selectedId: selectedFileId,
      stylesheetOptions,
      copyStatus,
      onselect: selectFile,
      onoptions: setStylesheetOptions,
      oncopy: copyFile,
      ondownload: downloadFile,
    }}
    name="the files"
  />

  <p role="status" class="sr-only" data-testid="theme-announcement">{announcement}</p>
</div>
