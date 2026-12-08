<script lang="ts">
  import type { Snippet } from 'svelte';

  import Button from '$lib/components/button';

  type Props = {
    id?: string;
    title: string;
    description: Snippet;
    action?: { label: string; run: () => void };
  };

  const { id, title, description, action }: Props = $props();
</script>

<div class="flex flex-wrap items-start justify-between gap-3">
  <div>
    <h3 {id} class="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
    <p class="text-base text-slate-600 dark:text-slate-300" aria-live="polite">
      {@render description()}
    </p>
  </div>
  {#if action}
    <Button variant="secondary" size="small" onclick={action.run}>{action.label}</Button>
  {/if}
</div>
