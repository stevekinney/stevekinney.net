<script lang="ts">
  import { page } from '$app/state';
  import { experimentSlugFromPath } from '$lib/experiments/related-experiments';
  import RelatedExperiments from '$lib/experiments/related-experiments.svelte';
  import type { Snippet } from 'svelte';

  const { children }: { children: Snippet } = $props();

  // The index lists every experiment already, so only an experiment's own page gets related links.
  const slug = $derived(experimentSlugFromPath(page.url.pathname));
</script>

<!--
  The site doesn't set `color-scheme`, so a native checkbox, radio, or select keeps its light
  drawing on the dark theme and glares. These pages are full of them. The wrapper has no box of
  its own, so the page's layout is untouched.
-->
<div class="contents [color-scheme:light] dark:[color-scheme:dark]">
  {@render children()}

  {#if slug}
    <RelatedExperiments {slug} />
  {/if}
</div>
