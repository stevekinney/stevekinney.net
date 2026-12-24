<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    /** Names the column beside the article for a screen reader. */
    asideLabel: string;
    aside: Snippet;
    children: Snippet;
  };

  const { asideLabel, aside, children }: Props = $props();
</script>

<!-- An article with a narrow column beside it that stays put while the article scrolls. -->
<div class="reading">
  <aside aria-label={asideLabel}>
    <div class="stay">{@render aside()}</div>
  </aside>
  <article>{@render children()}</article>
</div>

<style>
  .reading {
    display: grid;
    grid-template-columns: var(--aside) minmax(0, var(--reading));
    gap: 0 var(--aside-gap);
    padding-top: 44px;
  }

  aside {
    font-size: 15px;
    line-height: 21px;
  }

  .stay {
    position: sticky;
    top: 28px;
    display: grid;
    gap: 28px;
    max-height: calc(100vh - 56px);
    /* Room for a focus ring, which this scrolling column would otherwise cut off. */
    padding: 7px 8px 8px;
    margin-inline: -8px;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  @media (max-width: 899px) {
    .reading {
      display: block;
      padding-top: 24px;
    }

    .stay {
      position: static;
      gap: 10px;
      max-height: none;
      padding: 0 0 14px;
      margin-inline: 0;
      overflow: visible;
    }
  }
</style>
