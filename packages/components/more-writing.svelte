<script lang="ts">
  import type { PostWithSlug } from '$lib/post-types';

  import DateTime from './date.svelte';

  const { posts }: { posts: PostWithSlug[] } = $props();
</script>

<section aria-labelledby="more-writing">
  <h2 id="more-writing" class="title-section">More Writing</h2>
  <ul>
    {#each posts as post (post.slug)}
      <li>
        <a href="/writing/{post.slug}">
          <span class="title">{post.title}</span>
          <DateTime date={post.date} />
        </a>
      </li>
    {/each}
  </ul>
</section>

<style>
  section {
    padding-top: 72px;
  }

  h2 {
    padding-bottom: 22px;
  }

  a {
    display: grid;
    grid-template-columns: var(--aside) minmax(0, 1fr);
    gap: 0 var(--aside-gap);
    align-items: baseline;
    padding: 11px 0;
  }

  .title {
    font-size: 31px;
  }

  a:hover .title {
    text-shadow: var(--bend);
  }

  a :global(time) {
    grid-row: 1;
    grid-column: 1;
    color: var(--soft);
  }

  @media (max-width: 899px) {
    section {
      padding-top: 56px;
    }

    a,
    .title,
    a :global(time) {
      display: block;
    }

    .title {
      font-size: 27px;
    }

    a :global(time) {
      padding-top: 3px;
    }
  }
</style>
