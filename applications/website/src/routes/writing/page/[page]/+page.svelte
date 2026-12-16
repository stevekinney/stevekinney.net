<script lang="ts">
  import SEO from '$lib/components/seo.svelte';
  import WritingPostList from '$lib/components/writing-post-list.svelte';
  import Pagination from '$lib/components/pagination';
  import { buildWritingPageHref } from '@stevekinney/utilities/pagination';

  const { data } = $props();
</script>

<SEO title={data.title} description={data.description} />

<h1 class="sr-only">{data.title}</h1>

<WritingPostList posts={data.posts} />

<Pagination
  currentPage={data.currentPage}
  totalPages={data.totalPages}
  buildHref={buildWritingPageHref}
  class="mt-8"
/>
