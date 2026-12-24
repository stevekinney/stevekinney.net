<script lang="ts" generics="Item extends { href: string; title: string; description: string }">
  import type { Snippet } from 'svelte';

  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';

  type Props = {
    items: readonly Item[];
    columns?: 2 | 3;
    /** The level of each title. Three under a section's own heading, otherwise two. */
    level?: 2 | 3;
    /** Anything that belongs under an item's description, such as its links. */
    details?: Snippet<[Item]>;
  };

  const { items, columns = 2, level = 2, details }: Props = $props();
</script>

<ul class={['plates', columns === 3 && 'three']}>
  {#each items as item (item.href)}
    <li>
      <svelte:element this={`h${level}`} class="title heading">
        <a href={item.href}>{item.title}</a>
      </svelte:element>
      <p><CodeText text={item.description} /></p>
      {@render details?.(item)}
    </li>
  {/each}
</ul>

<style>
  .plates {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 44px 80px;
  }

  .heading {
    padding-bottom: 7px;
    font-size: var(--title-plate);
  }

  .heading a:hover {
    text-shadow: var(--bend);
  }

  p {
    font-size: 17px;
    line-height: 26px;
    color: var(--soft);
    text-wrap: pretty;
  }

  .three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 36px 56px;
  }

  .three .heading {
    font-size: var(--title-small);
  }

  .three p {
    font-size: 16px;
    line-height: 24px;
  }

  @media (max-width: 1199px) {
    .plates {
      gap: 40px 48px;
    }

    .three {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 599px) {
    .plates,
    .three {
      grid-template-columns: minmax(0, 1fr);
      gap: 34px;
    }
  }
</style>
