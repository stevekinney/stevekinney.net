<script lang="ts">
  import { onMount } from 'svelte';
  import type { Snippet } from 'svelte';

  import { merge } from '$merge';

  type Props = { label: string; children: Snippet; class?: string };
  const { label, children, class: className }: Props = $props();
  const id = $props.id();
  const hintId = `${id}-scroll`;
  let region: HTMLDivElement;
  let overflowing = $state(false);

  onMount(() => {
    const measure = () => {
      overflowing = region.scrollWidth > region.clientWidth;
    };

    const observer = new ResizeObserver(measure);
    observer.observe(region);
    if (region.firstElementChild) observer.observe(region.firstElementChild);
    measure();

    return () => observer.disconnect();
  });
</script>

{#if overflowing}
  <p id={hintId} class="mb-2 text-sm text-slate-600 dark:text-slate-300">
    Scroll sideways for more columns.
  </p>
{/if}
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={region}
  role="region"
  aria-label={label}
  aria-describedby={overflowing ? hintId : undefined}
  tabindex="0"
  class={merge(
    'focus-visible:outline-primary-600 relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2',
    className,
  )}
>
  {@render children()}
</div>
