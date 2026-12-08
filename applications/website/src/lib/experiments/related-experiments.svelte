<script lang="ts">
  import { relatedExperiments } from './related-experiments';
  import { experiments } from './registry';

  type Props = {
    /** The current experiment's slug. */
    slug: string;
  };

  const { slug }: Props = $props();

  const links = $derived(
    (relatedExperiments[slug] ?? []).flatMap(({ slug: target, reason }) => {
      const experiment = experiments.find((candidate) => candidate.slug === target);

      return experiment ? [{ ...experiment, reason }] : [];
    }),
  );
</script>

{#if links.length > 0}
  <nav aria-labelledby="related-experiments-heading" class="mt-12 space-y-4">
    <h2
      id="related-experiments-heading"
      class="text-xl font-bold text-balance text-slate-900 dark:text-white"
    >
      Related experiments
    </h2>
    <!--
      One column per link, so a row is never left with an empty slot. Each link's title and reason
      sit on rows the whole list shares, so a title that wraps doesn't push only its own reason
      down. The rule is above each link: the page's footer draws its own below.
    -->
    <ul class={['grid gap-x-5 gap-y-4', links.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3']}>
      {#each links as link (link.slug)}
        <li
          class="row-span-2 grid grid-rows-subgrid gap-y-1 border-t border-slate-200 pt-3 dark:border-slate-800"
        >
          <a
            href={link.path}
            class="decoration-primary-600 hover:text-primary-800 dark:hover:text-primary-200 focus:ring-primary-600 font-semibold decoration-2 underline-offset-4 focus:ring-2 focus:ring-offset-2 focus:outline-none dark:decoration-slate-400"
          >
            {link.title}
          </a>
          <p class="text-base text-slate-700 dark:text-slate-300">{link.reason}</p>
        </li>
      {/each}
    </ul>
  </nav>
{/if}
