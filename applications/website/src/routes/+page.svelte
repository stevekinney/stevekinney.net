<script lang="ts">
  import { addAffiliateParameters } from '@stevekinney/utilities/affiliate-url';
  import { description, title } from '@stevekinney/utilities/metadata';
  import { POSTS_PER_PAGE } from '@stevekinney/utilities/pagination';

  import DateTime from '$lib/components/date.svelte';
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import SiteFooter from '$lib/components/site-footer.svelte';
  import coursesData from '$lib/courses.toml';
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import type { Recording } from '$lib/recording-types';
  import { buildPersonSchema, buildWebSiteSchema } from '$lib/structured-data';

  import Biography from './biography.md';

  const { data } = $props();

  const recentPosts = $derived(data.posts.slice(0, POSTS_PER_PAGE));
  const recentRecordings = (coursesData.recording as Recording[]).slice(0, 15);

  const jsonLd = [buildWebSiteSchema(), buildPersonSchema()];
</script>

<SEO {title} {description} {jsonLd} />

<Masthead {title} home />

{#snippet cards(
  name: string,
  index: string,
  items: { href: string; title: string; description: string }[],
)}
  <section class="wide">
    <h2 class="title"><a href={index}>{name}</a></h2>
    <ul class="cards">
      {#each items as item (item.href)}
        <li>
          <a href={item.href}>
            <h3 class="title">{item.title}</h3>
            <p><CodeText text={item.description} /></p>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/snippet}

<div class="home">
  <Biography class="biography" />

  <div class="lists">
    <section>
      <h2 class="title"><a href="/writing">Writing</a></h2>
      <ul class="rows">
        {#each recentPosts as post (post.slug)}
          <li>
            <a href="/writing/{post.slug}">
              <span>{post.title}</span>
              <DateTime date={post.date} short />
            </a>
          </li>
        {/each}
      </ul>
    </section>

    <section>
      <h2 class="title"><a href="/courses">Courses</a></h2>
      <ul class="rows">
        {#each recentRecordings as recording (recording.slug)}
          <li>
            <a href={addAffiliateParameters(recording.href)}>
              <span>{recording.title}</span>
              {#if recording.duration}<span class="duration">{recording.duration}</span>{/if}
            </a>
          </li>
        {/each}
      </ul>
    </section>

    <SiteFooter />
  </div>

  {@render cards('Projects', '/projects', data.projects)}
  {@render cards('Experiments', '/experiments', data.experiments)}
</div>

<style>
  .home {
    display: grid;
    grid-template-rows: auto 1fr;
    grid-template-columns: 5fr 7fr;
    gap: 0 72px;
    padding: 28px 0 72px;
  }

  h2 {
    padding-bottom: 14px;
    font-size: 54px;
    line-height: 1.04;
  }

  h2 a:hover {
    text-shadow: var(--bend);
  }

  .home :global(.biography) {
    grid-column: 1;
    padding-top: 7px;
  }

  .home :global(.biography p) {
    padding-bottom: 15px;
    text-wrap: pretty;
  }

  .home :global(.biography p:first-child) {
    padding-bottom: 20px;
    font-family: var(--font-serif);
    font-size: 28px;
    font-weight: 500;
    font-variant-numeric: lining-nums;
    line-height: 1.28;
    letter-spacing: -0.01em;
  }

  .home :global(.biography strong) {
    font-weight: 650;
  }

  .home :global(.biography a) {
    font-weight: 500;
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-decoration-thickness: 2px;
    text-underline-offset: 3px;
  }

  .home :global(.biography p:first-child a) {
    font-weight: 650;
  }

  .home :global(.biography a:hover) {
    color: var(--accent);
  }

  .lists {
    display: grid;
    grid-column: 2;
    gap: 52px;
    align-content: start;
  }

  .rows a {
    display: flex;
    gap: 20px;
    justify-content: space-between;
    padding: 5.5px 0;
  }

  .rows span:first-child {
    font-weight: 500;
  }

  .rows a:hover span:first-child {
    color: var(--accent);
    text-decoration: underline;
  }

  .rows :global(time),
  .duration {
    flex: none;
    color: var(--soft);
  }

  .wide {
    grid-column: 1 / -1;
    padding-top: 64px;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 28px 40px;
    padding-top: 4px;
  }

  .cards a {
    display: block;
  }

  h3 {
    padding-bottom: 4px;
    font-size: 26px;
    font-weight: 600;
    line-height: 1.15;
  }

  .cards a:hover h3 {
    text-shadow: var(--bend);
  }

  .cards p {
    font-size: 15px;
    line-height: 22px;
    color: var(--soft);
    text-wrap: pretty;
  }

  @media (max-width: 1099px) {
    .home {
      column-gap: 48px;
    }

    .cards {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  /* A phone gets the first two paragraphs, then every list, the rest of the biography and the footer. */
  @media (max-width: 899px) {
    .home {
      display: flex;
      flex-direction: column;
      padding: 20px 0 48px;
    }

    .home :global(.biography) {
      display: contents;
    }

    .home :global(.biography p:first-child) {
      padding-top: 7px;
      font-size: 25px;
    }

    .lists {
      display: contents;
    }

    .lists section {
      order: 1;
      padding-top: 16px;
    }

    .lists section + section,
    .wide {
      padding-top: 48px;
    }

    .wide {
      order: 2;
    }

    .home :global(.biography p:nth-child(n + 3)) {
      order: 3;
    }

    .home :global(.biography p:nth-child(3)) {
      padding-top: 36px;
    }

    .lists :global(footer) {
      order: 4;
      padding-top: 32px;
    }

    h2 {
      font-size: min(44px, 14vw);
    }

    .rows a {
      padding: 10px 0;
    }

    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 599px) {
    .cards {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }

    .cards a {
      padding: 9px 0;
    }
  }
</style>
