<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import WritingPostList from '$lib/components/writing-post-list.svelte';
  import Pagination from '$lib/components/pagination';
  import { buildWritingPageHref } from '@stevekinney/utilities/pagination';

  const { data } = $props();
</script>

<SEO title={data.title} description={data.description} />

<Masthead title={data.title} />

<div class="pt-6 min-[900px]:pt-11">
  <WritingPostList posts={data.posts} />
  <Pagination
    currentPage={data.currentPage}
    totalPages={data.totalPages}
    buildHref={buildWritingPageHref}
  />
</div>
