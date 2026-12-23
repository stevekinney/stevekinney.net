<script lang="ts">
  type Link = { href: string; label: string; current?: boolean };

  type Props = {
    title: string;
    links: readonly Link[];
    /** Sets the title in the serif, for the name of a group of lessons. */
    named?: boolean;
  };

  const { title, links, named = false }: Props = $props();
</script>

<!-- A short list beside an article. A phone has the same links in the article itself. -->
{#if links.length > 0}
  <section>
    <h2 class={{ title: named, named }}>{title}</h2>
    <ul>
      {#each links as { href, label, current } (href)}
        <li><a {href} aria-current={current ? 'page' : undefined}>{label}</a></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  h2 {
    padding-bottom: 4px;
    font-weight: 700;
  }

  .named {
    padding-bottom: 7px;
    font-size: var(--title-list);
    font-weight: 600;
  }

  a {
    display: block;
    padding: 4px 0;
    color: var(--soft);
    text-wrap: pretty;
  }

  a:hover {
    color: var(--ink);
    text-decoration: underline;
  }

  a[aria-current] {
    font-weight: 700;
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }

  @media (max-width: 899px) {
    section {
      display: none;
    }
  }
</style>
