<script lang="ts">
  import SiteWordmark from './site-wordmark.svelte';

  type Props = {
    /** The page's title, and its one `h1`. */
    title: string;
    /** Sets the title as the large wordmark. Only the home page does this. */
    home?: boolean;
  };

  const { title, home = false }: Props = $props();

  const longestWord = $derived(Math.max(...title.split(/\s+/).map((word) => word.length)));

  // A short title can be enormous. A long one, or one with a long word, has to give way.
  const size = $derived.by(() => {
    if (title.length <= 12) return 'large';
    return title.length <= 18 ? 'medium' : 'small';
  });

  // The band is drawn by its own script, which can't see a page that changes without loading.
  // Pages that never run this load the script fresh, so they don't need it.
  $effect(() => {
    void title;
    document.dispatchEvent(new CustomEvent('bandchange'));
  });
</script>

<!--
  The masthead lives in `main`, so the page's title does too, and covers two of the page's rows: the
  band, and the menu that the layout puts beneath it.
-->
<div class="masthead">
  <div class="band" data-band={home ? 'home' : 'page'}>
    <!-- Empty on purpose. The band's script fills it, and nothing here may render inside it. -->
    <div class="screen" data-band-screen></div>
    {#if home}
      <h1 class="wordmark">
        <span class="sr-only">{title}</span>
        <SiteWordmark />
      </h1>
    {:else}
      <h1 class={['heading', size]} style:--longest-word={longestWord} data-band-heading>
        {title}
      </h1>
    {/if}
  </div>
</div>

<style>
  .masthead {
    display: grid;
    grid-row: 1 / span 2;
    grid-template-rows: subgrid;
    margin-inline: calc(var(--side) * -1);
  }

  .band {
    position: relative;
    padding: 104px var(--side) 40px;
    overflow: hidden;
    color: #fff;
    touch-action: pan-y;
    background: var(--band);
  }

  .band[data-band='home'] {
    height: clamp(260px, 40vh, 440px);
    padding: 0;
  }

  h1 {
    position: relative;
    pointer-events: none;
  }

  .wordmark {
    position: absolute;
    top: 50%;
    left: var(--side);
    width: min(46%, 620px);
    translate: 0 -50%;
  }

  .heading {
    width: fit-content;
    max-width: min(74%, 960px);
    font-family: var(--font-serif);
    font-size: var(--title-page);
    font-weight: 500;
    font-variant-ligatures: none;
    font-variant-numeric: lining-nums;
    line-height: 0.98;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  .medium {
    font-size: var(--title-page-medium);
    line-height: 0.95;
  }

  .large {
    max-width: none;
    margin-top: -10px;
    font-size: var(--title-page-large);
    line-height: 0.92;
    letter-spacing: -0.025em;
  }

  .screen {
    position: absolute;
    inset: 0;
  }

  .screen :global(canvas) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .screen :global(button) {
    position: absolute;
    cursor: pointer;
  }

  .screen :global([data-band-hit]) {
    cursor: grab;
  }

  .screen :global([data-band-hit]:active) {
    cursor: grabbing;
  }

  .screen :global(:focus-visible) {
    outline-color: #fff;
  }

  .screen :global([data-band-ball]) {
    position: absolute;
    top: 0;
    left: 0;
    display: none;
    background: var(--band-accent);
  }

  /* Once the band is drawn it prints the name itself, so only the dot stays in the document. */
  .band:global([data-live] [data-wordmark] path) {
    fill: none;
  }

  .band:global([data-playing]) {
    touch-action: none;
    cursor: none;
  }

  .band:global([data-playing] button) {
    visibility: hidden;
  }

  .band:global([data-playing] [data-band-ball]) {
    display: block;
  }

  .band:global([data-playing] [data-wordmark] rect) {
    opacity: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .screen :global([data-band-hit]) {
      cursor: pointer;
    }
  }

  @media (max-width: 899px) {
    .band {
      padding: 120px var(--side) 24px;
    }

    .band[data-band='home'] {
      height: 290px;
    }

    .wordmark {
      top: auto;
      bottom: 16px;
      width: min(calc(100% - 40px), 400px);
      translate: 0;
    }

    /* The serif averages a little under half an em a letter, so this fits the longest word. */
    .heading {
      --fit: calc((100vw - 2 * var(--side)) / (var(--longest-word) * 0.5));

      max-width: none;
      font-size: min(var(--title-page), var(--fit));
      /* Enlarged text can still outgrow the screen, and the band would cut it off. */
      overflow-wrap: anywhere;
      line-height: 1;
    }

    .medium {
      font-size: min(var(--title-page-medium), var(--fit));
    }

    .large {
      margin-top: -2px;
      font-size: min(var(--title-page-large), var(--fit));
      line-height: 0.92;
    }
  }
</style>
