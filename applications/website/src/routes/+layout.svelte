<script lang="ts">
  import { dev } from '$app/environment';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import { author } from '@stevekinney/utilities/metadata';
  import serifFont from '@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url';
  import sansFont from '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?url';
  import buildHash from 'virtual:content-enhancements-build-hash';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';

  import Navigation from '$lib/components/navigation.svelte';
  import SiteFooter from '$lib/components/site-footer.svelte';
  import SiteWordmark from '$lib/components/site-wordmark.svelte';
  import '../app.css';

  const { children }: { children?: Snippet } = $props();

  // The home page sets the name large in its own band, and the footer beside its lists.
  const home = $derived(page.route.id === '/');

  const screensaverUrl = `${base}/generated/content-enhancements/screensaver.js?v=${buildHash}`;

  // Prerendered pages show their controls before any event handler exists, so
  // a click or keystroke that early goes nowhere. Integration tests wait for
  // this marker before interacting. Pages with `csr = false` never set it.
  onMount(() => {
    document.documentElement.dataset.hydrated = 'true';
  });
</script>

<svelte:head>
  <link rel="preload" href={serifFont} as="font" type="font/woff2" crossorigin="anonymous" />
  <link rel="preload" href={sansFont} as="font" type="font/woff2" crossorigin="anonymous" />
  <script type="module" src={screensaverUrl}></script>
  {#if dev}
    <!-- Content pages disable hydration but still need development reload notifications. -->
    <script type="module" src="/@vite/client"></script>
  {/if}
</svelte:head>

<a class="skip" href="#main-content">Skip to main content</a>

<div class="site">
  {#if !home}
    <!-- Not a heading: every page names itself with the one `h1` inside `main`. -->
    <header>
      <a href="/" aria-label={`${author}, home`}><SiteWordmark /></a>
    </header>
  {/if}

  <div class="menu"><Navigation /></div>

  <main id="main-content" data-content-container>
    {@render children?.()}
  </main>

  {#if !home}
    <div class="closing"><SiteFooter /></div>
  {/if}
</div>

<style>
  /*
   * The first row is the band and the second is the menu. `main` spans both, so the band can hold
   * the page's `h1` and stay inside `main`; `masthead.svelte` covers the two rows, and whatever the
   * page renders after it takes the rows that follow. The header lies over the band.
   */
  .site {
    display: grid;
    grid-template-rows: repeat(8, auto) 1fr;
    grid-template-columns: minmax(0, 1fr);
    min-height: 100vh;
  }

  main {
    display: grid;
    grid-row: 1 / span 8;
    grid-column: 1;
    grid-template-rows: subgrid;
    grid-template-columns: minmax(0, 1fr);
    padding-inline: var(--side);
  }

  header,
  .menu {
    z-index: 1;
    grid-column: 1;
  }

  header {
    grid-row: 1;
    width: 150px;
    height: fit-content;
    margin: 28px var(--side) 0;
    color: #fff;
  }

  header a {
    display: block;
  }

  header a:focus-visible {
    outline-color: #fff;
  }

  /* The band prints the name itself once it is drawn. */
  .site:has(:global([data-band][data-live])) header :global(path) {
    fill: none;
  }

  .menu {
    grid-row: 2;
    height: fit-content;
  }

  .closing {
    grid-row: 9;
    grid-column: 1;
    align-self: end;
    padding: 72px var(--side) 56px;
  }

  .skip {
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 3;
    padding: 8px 14px;
    font-weight: 650;
    color: var(--paper);
    background: var(--ink);
  }

  .skip:not(:focus) {
    translate: 0 -200%;
  }

  @media print {
    .menu,
    .closing,
    .skip {
      display: none;
    }
  }

  @media (max-width: 899px) {
    header {
      width: 124px;
      margin-top: 86px;
    }

    .closing {
      padding: 56px var(--side) 40px;
    }
  }
</style>
