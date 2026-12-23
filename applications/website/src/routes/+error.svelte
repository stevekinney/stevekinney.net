<script lang="ts">
  import { page } from '$app/state';

  import Masthead from '$lib/components/masthead.svelte';
</script>

<Masthead title={String(page.status)} />

<p class="introduction pt-6 min-[900px]:pt-11">{page.error?.message}.</p>
