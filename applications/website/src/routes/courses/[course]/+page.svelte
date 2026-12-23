<script lang="ts">
  import { page } from '$app/state';
  import Abstract from '$lib/components/abstract.svelte';
  import AsideLinks from '$lib/components/aside-links.svelte';
  import ContentEnhancements from '$lib/components/content-enhancements.svelte';
  import Masthead from '$lib/components/masthead.svelte';
  import OpenInObsidian from '$lib/components/open-in-obsidian.svelte';
  import PullRequest from '$lib/components/pull-request.svelte';
  import ReadingLayout from '$lib/components/reading-layout.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { collectLessonItems } from '$lib/lesson-navigation';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema, buildCourseSchema } from '$lib/structured-data';

  const { data } = $props();

  const lessonCount = $derived(collectLessonItems(data.contents).length);
  const partCount = $derived(data.contents?.section.length ?? 0);
  const count = (total: number, noun: string): string =>
    `${total} ${total === 1 ? noun : `${noun}s`}`;

  const contents = $derived(data.headings.map(({ id, text }) => ({ href: `#${id}`, label: text })));

  const courseJsonLd = $derived([
    buildCourseSchema({
      name: data.title,
      description: data.description,
      courseUrl: `${url}/courses/${page.params.course}`,
      datePublished: data.date,
      dateModified: data.modified,
    }),
    buildBreadcrumbSchema([
      { name: 'Courses', url: `${url}/courses` },
      { name: data.title, url: `${url}/courses/${page.params.course}` },
    ]),
  ]);
</script>

<SEO
  title={data.title}
  description={data.description}
  date={data.date}
  modified={data.modified}
  jsonLd={courseJsonLd}
/>

<ContentEnhancements />

<Masthead title={data.title} />

<ReadingLayout asideLabel="About this course">
  {#snippet aside()}
    {#if lessonCount > 0}
      <div>
        <p class="font-bold">{count(lessonCount, 'lesson')} in {count(partCount, 'part')}</p>
        <p><a class="underlined font-bold" href="#lessons">See them all</a></p>
      </div>
    {/if}
    <AsideLinks title="On this page" links={contents} />
  {/snippet}

  <OpenInObsidian repositoryPath={data.sourcePath} />
  <Abstract label="About this course" text={data.description} />
  <div data-content-document>
    <div class="prose dark:prose-invert max-w-none">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
      {@html data.contentHtml}
    </div>
  </div>
  <PullRequest repositoryPath={data.sourcePath} modified={data.modified} />
</ReadingLayout>
