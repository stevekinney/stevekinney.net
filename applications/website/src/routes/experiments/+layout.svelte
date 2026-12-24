<script lang="ts">
  import { page } from '$app/state';
  import { experimentSlugFromPath } from '$lib/experiments/related-experiments';
  import RelatedExperiments from '$lib/experiments/related-experiments.svelte';
  import type { Snippet } from 'svelte';

  const { children }: { children: Snippet } = $props();

  // The index lists every experiment already, so only an experiment's own page gets related links.
  const slug = $derived(experimentSlugFromPath(page.url.pathname));
</script>

{@render children()}

{#if slug}
  <RelatedExperiments {slug} />
{/if}
