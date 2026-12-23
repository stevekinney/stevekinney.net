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
  import { findCourseSection, getLessonNavigation, lessonHref } from '$lib/lesson-navigation';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema, buildLessonSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = $derived([
    buildLessonSchema({
      name: data.title,
      description: data.description,
      lessonUrl: `${url}/courses/${data.course.slug}/${page.params.lesson}`,
      courseName: data.course.title,
      courseUrl: `${url}/courses/${data.course.slug}`,
      dateModified: data.modified,
    }),
    buildBreadcrumbSchema([
      { name: 'Courses', url: `${url}/courses` },
      { name: data.course.title, url: `${url}/courses/${data.course.slug}` },
      { name: data.title, url: `${url}/courses/${data.course.slug}/${page.params.lesson}` },
    ]),
  ]);

  const lessonNavigation = $derived(getLessonNavigation(data.course.contents, page.params.lesson));
  const previousLesson = $derived(lessonNavigation.previous);
  const nextLesson = $derived(lessonNavigation.next);

  const section = $derived(findCourseSection(data.course.contents, page.params.lesson));
  const sectionLessons = $derived(
    (section?.item ?? []).map(({ href, title }) => {
      const address = lessonHref(data.course.slug, href);
      return { href: address, label: title, current: address === page.url.pathname };
    }),
  );
  const contents = $derived(data.headings.map(({ id, text }) => ({ href: `#${id}`, label: text })));
</script>

<SEO
  title={`${data.title} | ${data.course.title}`}
  description={data.description}
  modified={data.modified}
  {jsonLd}
/>

<ContentEnhancements />

<Masthead title={data.title} />

<ReadingLayout asideLabel="About this lesson">
  {#snippet aside()}
    <p>
      <a class="underlined font-bold" href="/courses/{data.course.slug}">{data.course.title}</a>
    </p>
    {#if section?.title}
      <AsideLinks named title={section.title} links={sectionLessons} />
    {/if}
    <AsideLinks title="On this page" links={contents} />
  {/snippet}

  <OpenInObsidian repositoryPath={data.sourcePath} />
  <Abstract label="About this lesson" text={data.description} />
  <div data-content-document>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html data.contentHtml}
  </div>

  {#if previousLesson || nextLesson}
    <nav aria-label="Lesson navigation">
      {#if nextLesson}
        <a class="next" rel="next" href="/courses/{data.course.slug}/{nextLesson.slug}">
          <span>Next</span>
          <span class="title">{nextLesson.title}</span>
        </a>
      {/if}
      {#if previousLesson}
        <p>
          Previous:
          <a class="underlined" rel="prev" href="/courses/{data.course.slug}/{previousLesson.slug}"
            >{previousLesson.title}</a
          >
        </p>
      {/if}
    </nav>
  {/if}

  <PullRequest repositoryPath={data.sourcePath} modified={data.modified} />
</ReadingLayout>

<style>
  nav {
    padding-top: 40px;
  }

  nav,
  .next span {
    display: block;
  }

  .next,
  p {
    font-size: 17px;
    color: var(--soft);
  }

  .next .title {
    font-size: var(--title-next);
    line-height: 1.04;
    color: var(--ink);
  }

  .next:hover .title {
    text-shadow: var(--bend);
  }

  nav p {
    padding-top: 14px;
  }
</style>
