<script lang="ts">
  type Props = {
    currentPage: number;
    totalPages: number;
    buildHref: (page: number) => string;
  };

  const { currentPage, totalPages, buildHref }: Props = $props();

  const pages = $derived(Array.from({ length: totalPages }, (_, index) => index + 1));
</script>

{#if totalPages > 1}
  <nav aria-label="Pagination">
    <ul>
      {#if currentPage > 1}
        <li><a href={buildHref(currentPage - 1)} rel="prev">Previous</a></li>
      {/if}
      {#each pages as page (page)}
        <li>
          <a href={buildHref(page)} aria-current={page === currentPage ? 'page' : undefined}>
            {page}
          </a>
        </li>
      {/each}
      {#if currentPage < totalPages}
        <li><a href={buildHref(currentPage + 1)} rel="next">Next</a></li>
      {/if}
    </ul>
  </nav>
{/if}

<style>
  /* Lines up with the titles above it, past the column of dates. */
  nav {
    padding: 6px 0 0 calc(var(--aside) + var(--aside-gap));
  }

  ul {
    display: flex;
    gap: 4px;
    font-size: 18px;
    font-weight: 650;
  }

  a {
    display: grid;
    place-items: center;
    min-width: 44px;
    height: 44px;
    padding: 0 8px;
  }

  a:hover {
    color: var(--accent);
  }

  a[aria-current] {
    color: var(--paper);
    background: var(--ink);
  }

  @media (max-width: 899px) {
    nav {
      padding-left: 0;
    }
  }
</style>
