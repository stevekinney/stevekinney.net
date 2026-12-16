<script lang="ts">
  import { onMount, tick } from 'svelte';

  import { replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import SEO from '$lib/components/seo.svelte';
  import { copyText } from '$lib/experiments/copy-text';
  import { downloadText } from '$lib/experiments/download-text';
  import LazySection from '$lib/experiments/lazy-section.svelte';
  import PasteBox from '$lib/experiments/paste-box.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';
  import Disclosure from '$lib/experiments/disclosure.svelte';

  import ControlsPanel from './controls-panel.svelte';
  import { defaultConfiguration } from './configuration';
  import type { Configuration, SemanticColorName } from './configuration';
  import type { ConfigurationActions } from './configuration-actions';
  import { summarizeContrast, themeAnnouncement } from './display';
  import { experiment } from './experiment';
  import { bodyClasses, headingClasses } from './field-styles';
  import { generateTheme, safeGenerateTheme } from './generate-theme';
  import type { Theme } from './generate-theme';
  import { googleFontsStylesheet } from './google-fonts';
  import { buildOutputFiles, buildSetupPrompt } from './output-files';
  import type { OutputFileId, SetupPromptTarget } from './output-files';
  import ModeToggle from './mode-toggle.svelte';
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
  let pasteMessage = $state<string | null>(null);
  let pasteError = $state<string | null>(null);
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

  /** Applies what was pasted. The text stays in the box either way, so it can be corrected. */
  const usePaste = (text: string): boolean => {
    pasteError = applyPastedTheme(text);
    pasteMessage = pasteError ? null : announcement;
    startingMessage = null;

    return false;
  };

  const loadSample = (): void => {
    actions.reset();
    pasteMessage = null;
    pasteError = null;
    startingMessage = startingPointMessage('sample', 'theme');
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
      ? `Copied \`${file.fileName}\`.`
      : 'Couldn’t copy. Select the text below and copy it instead.';

    return copied;
  };

  const downloadFile = (id: OutputFileId): void => {
    const file = files.find((entry) => entry.id === id);
    if (!file) return;

    downloadText(file.fileName, file.content, file.mimeType);
    copyStatus = `Downloaded \`${file.fileName}\`.`;
  };

  const copySetupPrompt = async (target: SetupPromptTarget): Promise<void> => {
    const copied = await copyText(
      buildSetupPrompt(files, target, googleFontsStylesheet(theme.configuration.fonts)),
    );
    const name = target === 'tailwind' ? '`Tailwind` and `shadcn/ui`' : 'design tokens';
    copyStatus = copied
      ? `Copied the ${name} setup prompt.`
      : 'Couldn’t copy the setup prompt. Check your browser’s clipboard permissions and try again.';
  };

  onMount(() => {
    // The page is prerendered light. Start the preview on the visitor's own scheme instead, so a
    // dark screen does not open on a white panel.
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) previewMode = 'dark';

    // The address can only be read here, for the same reason.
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

<div class="space-y-8 sm:space-y-12">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Design Token Generator
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Pick a brand color to generate light and dark themes. Preview <code>shadcn/ui</code>’s Nova
      components and check their contrast. The
      <a
        href="#files"
        class="text-primary-700 dark:text-primary-300 font-semibold underline underline-offset-2"
        >Files</a
      >
      section includes a stylesheet for <code>Tailwind CSS 4</code> and <code>shadcn/ui</code>
      projects and token exports in the
      <a
        href="https://www.designtokens.org/"
        class="text-primary-700 dark:text-primary-300 font-semibold underline underline-offset-2"
        >Design Tokens Community Group</a
      > format.
    </p>
  </header>

  {#if linkNotice}
    <p
      role="status"
      data-testid="link-notice"
      class="max-w-3xl text-base text-slate-700 dark:text-slate-200"
    >
      {linkNotice}
    </p>
  {/if}

  <ControlsPanel {configuration} {theme} {actions}>
    {#snippet answer(brandInvalid)}
      <VerdictPanel
        verdict={brandInvalid
          ? {
              headline: `The preview still uses \`${theme.brand.hex}\`.`,
              detail: verdict.headline,
              steps: ['Enter a valid brand color to update the theme.'],
            }
          : verdict}
        label="Contrast verdict"
        testId="verdict"
        class="max-w-none"
      >
        {#if verdict.tone === 'problem'}
          <a
            href="#contrast-heading"
            class="text-primary-700 dark:text-primary-300 underline underline-offset-2"
            >Open the contrast report</a
          >
        {/if}
      </VerdictPanel>
    {/snippet}
    {#snippet preview()}
      <Preview {theme} mode={previewMode} onmodechange={setPreviewMode} />
    {/snippet}
    {#snippet paste()}
      <!-- Folded, because most people start from one color. Someone with a theme already opens it. -->
      <Disclosure summary="Paste colors you already have" testId="paste-theme">
        <PasteBox
          id="paste-theme"
          label="A `:root` block or a list of hex colors"
          action="Apply to the theme"
          rows={4}
          placeholder={':root {\n  --primary: #4338ca;\n  --radius: 0.5rem;\n}'}
          disabled={!ready}
          onSubmit={usePaste}
          message={pasteMessage}
          error={pasteError}
        >
          {#snippet help()}
            From a <code class="whitespace-nowrap">:root</code> block it reads
            <code class="whitespace-nowrap">--primary</code> as the brand color, plus
            <code class="whitespace-nowrap">--destructive</code> and
            <code class="whitespace-nowrap">--radius</code>. From a list of hex colors, the first is
            the brand color and the next two become the second and third.
          {/snippet}
        </PasteBox>
      </Disclosure>
    {/snippet}
    {#snippet start()}
      <StartingPoint
        noun="theme"
        onSample={loadSample}
        disabled={!ready}
        message={startingMessage}
      />
    {/snippet}
  </ControlsPanel>

  <!-- Everything below the preview loads after the page is interactive, to keep the first chunk
       small. The files come first: they are what the page is for, and the scales and the contrast
       report are reference. -->
  <section id="files" aria-labelledby="files-heading" class="scroll-mt-6 space-y-4">
    <div class="space-y-1">
      <h2 id="files-heading" class={headingClasses}>Files</h2>
      <p class={bodyClasses}>
        A stylesheet for <code>Tailwind</code> and <code>shadcn</code>, token files in the Design
        Tokens Community Group format (2025.10), and a short implementation brief for an agent.
      </p>
    </div>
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
        oncopysetup: copySetupPrompt,
        ondownload: downloadFile,
      }}
      name="the files"
    />
  </section>

  <section aria-labelledby="scales-heading" class="space-y-6">
    <div class="space-y-1">
      <h2 id="scales-heading" class={headingClasses}>Scales</h2>
      <p class={bodyClasses}>
        Every scale runs from 50 to 950. Each swatch shows its step and hex. The OKLCH values are in
        the table at the end of this section.
      </p>
    </div>
    <LazySection
      load={() => import('./scales-section.svelte')}
      props={{ theme }}
      name="the scales"
    />
  </section>

  <section aria-labelledby="contrast-heading" class="space-y-4">
    <div class="max-w-3xl space-y-1">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="contrast-heading" class={headingClasses}>Contrast report</h2>
        <ModeToggle label="Contrast report mode" mode={previewMode} onchange={setPreviewMode} />
      </div>
      <p class={bodyClasses}>
        Every foreground and background pair the theme uses, checked against the ratio its role
        needs, in light and dark mode. Pairs that fall short are listed first.
      </p>
    </div>
    <LazySection
      load={() => import('./contrast-report.svelte')}
      props={{ theme, mode: previewMode }}
      name="the contrast report"
    />
  </section>

  <p role="status" class="sr-only" data-testid="theme-announcement">{announcement}</p>
</div>
