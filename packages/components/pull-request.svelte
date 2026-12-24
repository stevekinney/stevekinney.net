<script lang="ts">
  import type { RepositoryPath } from '$lib/repository-path';

  import DateTime from './date.svelte';

  type Props = {
    repositoryPath: RepositoryPath;
    /** When the page last changed, if that is known. */
    modified?: string;
  };

  const { repositoryPath, modified }: Props = $props();
</script>

<p>
  See something that looks a little off? Feel free to
  <a
    class="underlined"
    href="https://github.com/stevekinney/stevekinney.net/blob/main/{repositoryPath}"
    >open a pull request</a
  >.
  {#if modified}Last modified on <DateTime date={modified} />.{/if}
</p>

<style>
  p {
    padding-top: 18px;
    color: var(--soft);
  }
</style>
