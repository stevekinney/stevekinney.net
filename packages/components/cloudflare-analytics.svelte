<script lang="ts">
  type Props = {
    /** The Web Analytics site token. It is public: the beacon sends it from every page. */
    token?: string;
  };

  let { token = __CLOUDFLARE_ANALYTICS_TOKEN__ }: Props = $props();
</script>

<!--
  Site-wide Cloudflare Web Analytics, rendered once from the root layout. Content
  pages render with `csr = false`, so a script injected from client code would
  never run on them. Emitting the beacon directly into `<svelte:head>` prerenders
  it into the HTML, so it loads on both prerendered content pages and hydrating
  routes with a single mechanism.

  Without a token the component emits nothing: a beacon with no token reports to
  no site. The script host and its reporting endpoint must stay allowed by the site
  Content Security Policy in `packages/utilities/response-headers.ts`; the host is
  spelled out here so the root layout does not bundle the header policy.
-->
<svelte:head>
  {#if token}
    <script
      defer
      src="https://static.cloudflareinsights.com/beacon.min.js"
      data-cf-beacon={JSON.stringify({ token })}
    ></script>
  {/if}
</svelte:head>
