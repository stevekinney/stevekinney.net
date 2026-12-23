<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import WritingPostList from '$lib/components/writing-post-list.svelte';
  import Pagination from '$lib/components/pagination';
  import { buildWritingPageHref } from '@stevekinney/utilities/pagination';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([{ name: 'Writing', url: `${url}/writing` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title="Writing" />

<div class="pt-6 min-[900px]:pt-11">
  <WritingPostList posts={data.posts} leading />
  <Pagination
    currentPage={data.currentPage}
    totalPages={data.totalPages}
    buildHref={buildWritingPageHref}
  />
</div>
