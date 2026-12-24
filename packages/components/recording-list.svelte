<script lang="ts">
  import type { Recording } from '$lib/recording-types';
  import { addAffiliateParameters } from '@stevekinney/utilities/affiliate-url';

  const { recordings }: { recordings: readonly Recording[] } = $props();
</script>

<!-- The pictures are gray until you point at one, so the page stays black and white. -->
<ul>
  {#each recordings as { slug, title, description, href, imageSource, duration } (slug)}
    <li>
      <a href={addAffiliateParameters(href)}>
        {#if imageSource}
          <img src={imageSource} alt="" width="640" height="360" loading="lazy" decoding="async" />
        {/if}
        <h3 class="title">{title}</h3>
        <p>{description}</p>
        {#if duration}<p class="duration">{duration}</p>{/if}
      </a>
    </li>
  {/each}
</ul>

<style>
  ul {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 40px 56px;
  }

  a {
    display: block;
  }

  img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    filter: grayscale(1) contrast(1.08);
    transition: filter 0.25s;
  }

  a:hover img,
  a:focus-visible img {
    filter: none;
  }

  h3 {
    padding: 14px 0 5px;
    font-size: var(--title-list);
    line-height: 1.15;
  }

  a:hover h3 {
    text-shadow: var(--bend);
  }

  p {
    font-size: 16px;
    line-height: 24px;
    color: var(--soft);
  }

  .duration {
    padding-top: 6px;
    font-weight: 600;
    color: var(--ink);
  }

  @media (max-width: 1099px) {
    ul {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 419px) {
    ul {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    img {
      transition: none;
    }
  }
</style>
