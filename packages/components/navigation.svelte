<script lang="ts">
  import { page } from '$app/state';
  import type { PictureName } from '@stevekinney/utilities/pictures';

  import Picture from './picture.svelte';

  type Item = { href: string; label: string; picture: PictureName };

  const items: Item[] = [
    { href: '/writing', label: 'Writing', picture: 'writing' },
    { href: '/courses', label: 'Courses', picture: 'courses' },
    { href: '/projects', label: 'Projects', picture: 'projects' },
    { href: '/experiments', label: 'Experiments', picture: 'experiments' },
    { href: 'https://lostgradient.com/', label: 'Lost Gradient', picture: 'raven' },
    { href: 'https://buttondown.com/stevekinney', label: 'Newsletter', picture: 'mail' },
  ];

  const currentFor = (href: string): 'page' | 'location' | undefined => {
    if (page.url.pathname === href) return 'page';
    return page.url.pathname.startsWith(`${href}/`) ? 'location' : undefined;
  };
</script>

<!-- `data-picture` names what the band shows while an item is pointed at. -->
<nav aria-label="Main Navigation">
  {#each items as { href, label, picture } (href)}
    <a {href} data-picture={picture} aria-current={currentFor(href)}>
      <Picture name={picture} />
      <span>{label}</span>
    </a>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    justify-content: space-between;
    padding: 14px var(--side) 0;
  }

  a {
    display: flex;
    gap: 11px;
    align-items: center;
    min-height: 48px;
    font-weight: 650;
  }

  a:hover {
    color: var(--accent);
  }

  a[aria-current] span {
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-decoration-thickness: 3px;
    text-underline-offset: 8px;
  }

  nav :global(.picture) {
    flex: none;
    width: 30px;
    height: 30px;
  }

  /* The page icon is narrower than its box, so it is nudged out to line up with the text below. */
  a:first-child :global(.picture) {
    margin-left: -5px;
  }

  @media (max-width: 1099px) {
    nav {
      flex-wrap: wrap;
    }

    a {
      gap: 8px;
    }

    nav :global(.picture) {
      width: 26px;
      height: 26px;
    }
  }

  @media (max-width: 899px) {
    nav {
      display: grid;
      grid-template-columns: repeat(3, auto);
      justify-content: space-between;
      padding-top: 12px;
    }

    a {
      gap: 7px;
      min-height: 44px;
      font-size: 14px;
      line-height: 20px;
    }

    a[aria-current] span {
      text-underline-offset: 5px;
    }

    nav :global(.picture) {
      width: 22px;
      height: 22px;
    }

    a:first-child :global(.picture) {
      margin-left: 0;
    }
  }

  @media (max-width: 429px) {
    a {
      gap: 5px;
      font-size: 13.5px;
    }

    nav :global(.picture) {
      width: 18px;
      height: 18px;
    }
  }

  @media (max-width: 349px) {
    nav {
      grid-template-columns: repeat(2, auto);
      column-gap: 32px;
      justify-content: start;
    }
  }
</style>
