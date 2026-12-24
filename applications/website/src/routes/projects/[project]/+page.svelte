<script lang="ts">
  import ContentEnhancements from '$lib/components/content-enhancements.svelte';
  import Masthead from '$lib/components/masthead.svelte';
  import OpenInObsidian from '$lib/components/open-in-obsidian.svelte';
  import ProjectLinks from '$lib/components/project-links.svelte';
  import PullRequest from '$lib/components/pull-request.svelte';
  import ReadingLayout from '$lib/components/reading-layout.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = $derived(
    buildBreadcrumbSchema([
      { name: 'Projects', url: `${url}/projects` },
      { name: data.project.name, url: `${url}/projects/${data.project.slug}` },
    ]),
  );
</script>

<SEO title={data.project.name} description={data.project.description} {jsonLd} />

<ContentEnhancements />

<Masthead title={data.project.name} />

<ReadingLayout asideLabel="About this project">
  {#snippet aside()}
    <div class="max-[899px]:pb-4">
      <p class="font-bold">Links</p>
      <ProjectLinks project={data.project} stacked />
    </div>
  {/snippet}

  <OpenInObsidian repositoryPath={data.sourcePath} />
  <p class="introduction pb-[30px]">{data.project.description}</p>
  {#if data.project.youtubeEmbedUrl}
    <div class="mb-[30px] aspect-video">
      <iframe
        class="size-full"
        src={data.project.youtubeEmbedUrl}
        title={`${data.project.name} on YouTube`}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
      ></iframe>
    </div>
  {/if}

  <div data-content-document>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html data.contentHtml}
  </div>
  <PullRequest repositoryPath={data.sourcePath} />
</ReadingLayout>
