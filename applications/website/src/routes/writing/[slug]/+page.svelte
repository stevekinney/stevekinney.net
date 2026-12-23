<script lang="ts">
  import AsideLinks from '$lib/components/aside-links.svelte';
  import ContentEnhancements from '$lib/components/content-enhancements.svelte';
  import DateTime from '$lib/components/date.svelte';
  import Masthead from '$lib/components/masthead.svelte';
  import MoreWriting from '$lib/components/more-writing.svelte';
  import OpenInObsidian from '$lib/components/open-in-obsidian.svelte';
  import PullRequest from '$lib/components/pull-request.svelte';
  import ReadingLayout from '$lib/components/reading-layout.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildArticleSchema, buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const contents = $derived(data.headings.map(({ id, text }) => ({ href: `#${id}`, label: text })));
  const morePosts = $derived(data.posts.filter(({ slug }) => slug !== data.slug).slice(0, 6));

  const jsonLd = $derived([
    buildArticleSchema({
      title: data.meta.title,
      description: data.meta.description,
      datePublished: data.meta.date,
      dateModified: data.meta.modified,
      articleUrl: `${url}/writing/${data.slug}`,
      imageUrl: `${url}/writing/${data.slug}/open-graph.jpg`,
    }),
    buildBreadcrumbSchema([
      { name: 'Home', url },
      { name: 'Writing', url: `${url}/writing` },
      { name: data.meta.title, url: `${url}/writing/${data.slug}` },
    ]),
  ]);
</script>

<SEO
  title={data.meta.title}
  description={data.meta.description}
  date={data.meta.date}
  modified={data.meta.modified}
  type="article"
  {jsonLd}
/>

<ContentEnhancements />

<Masthead title={data.meta.title} />

<ReadingLayout asideLabel="About this post">
  {#snippet aside()}
    <p class="font-bold"><DateTime date={data.meta.date} /></p>
    <AsideLinks title="On this page" links={contents} />
  {/snippet}

  <OpenInObsidian repositoryPath={data.sourcePath} />
  <p class="introduction pb-[30px]">{data.meta.description}</p>
  <div data-content-document>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html data.contentHtml}
  </div>
  <PullRequest repositoryPath={data.sourcePath} modified={data.meta.modified} />
</ReadingLayout>

<MoreWriting posts={morePosts} />
