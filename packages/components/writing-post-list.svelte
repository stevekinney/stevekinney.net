<script lang="ts">
  import type { PostWithSlug } from '$lib/post-types';

  import DateTime from './date.svelte';

  type Props = {
    posts: PostWithSlug[];
    /** Sets the first post larger than the rest, for the page that opens on the newest one. */
    leading?: boolean;
  };

  const { posts, leading = false }: Props = $props();
</script>

<ul class={{ leading }}>
  {#each posts as post (post.slug)}
    <li>
      <a href="/writing/{post.slug}">
        <span class="title">{post.title}</span>
        <DateTime date={post.date} />
        <span class="description">{post.description}</span>
      </a>
    </li>
  {/each}
</ul>

<style>
  li {
    padding-bottom: 30px;
  }

  a {
    display: grid;
    grid-template-columns: var(--aside) minmax(0, var(--reading));
    gap: 4px var(--aside-gap);
    align-items: baseline;
  }

  .title {
    font-size: var(--title-story);
    text-wrap: pretty;
  }

  a:hover .title {
    text-shadow: var(--bend);
  }

  a :global(time) {
    grid-row: 1;
    grid-column: 1;
    color: var(--soft);
  }

  .description {
    grid-column: 2;
    font-size: 17px;
    line-height: 26px;
    color: var(--soft);
    text-wrap: pretty;
  }

  .leading li:first-child {
    padding-bottom: 52px;
  }

  .leading li:first-child .title {
    font-size: var(--title-section);
    text-wrap: balance;
    line-height: 1;
    letter-spacing: -0.02em;
  }

  .leading li:first-child .description {
    padding-top: 8px;
    font-size: 21px;
    line-height: 30px;
  }

  @media (max-width: 899px) {
    a {
      display: block;
    }

    .title,
    .description,
    a :global(time) {
      display: block;
    }

    .description,
    a :global(time) {
      padding-top: 4px;
    }

    .leading li:first-child .description {
      font-size: 18px;
      line-height: 27px;
    }
  }
</style>
