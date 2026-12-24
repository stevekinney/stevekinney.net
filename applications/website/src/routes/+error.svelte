<script lang="ts">
  import { page } from '$app/state';

  import Masthead from '$lib/components/masthead.svelte';

  const missing = $derived(page.status === 404);
</script>

<Masthead title={String(page.status)} />

<div class="pt-6 min-[900px]:pt-11">
  <p class="introduction">
    {#if missing}
      There’s no page at this address. It may have moved, or it may never have existed.
    {:else}
      {page.error?.message ?? 'Something went wrong'}. Reloading the page might fix it.
    {/if}
  </p>
  <p class="pt-5 text-[17px] leading-[27px]">
    Try the <a class="underlined" href="/writing">latest writing</a>, the
    <a class="underlined" href="/courses">courses</a>, or the
    <a class="underlined" href="/">home page</a>.
  </p>
</div>
