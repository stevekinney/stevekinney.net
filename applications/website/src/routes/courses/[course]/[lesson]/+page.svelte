<script lang="ts">
  import { page } from '$app/state';
  import ContentEnhancements from '$lib/components/content-enhancements.svelte';
  import Date from '$lib/components/date.svelte';
  import OpenInObsidian from '$lib/components/open-in-obsidian.svelte';
  import PullRequest from '$lib/components/pull-request.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { getLessonNavigation } from '$lib/lesson-navigation';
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
  const prevLesson = $derived(lessonNavigation.previous);
  const nextLesson = $derived(lessonNavigation.next);
</script>

<SEO
  title={`${data.title} | ${data.course.title}`}
  description={data.description}
  modified={data.modified}
  {jsonLd}
/>

<ContentEnhancements />

<OpenInObsidian repositoryPath={data.sourcePath} />

<div class="space-y-10">
  <nav aria-label="Breadcrumb" class="space-y-2">
    <ol class="flex gap-2">
      <li>
        <a href="/courses" class="text-primary-600 dark:text-primary-200 block">Courses</a>
      </li>
      <li aria-hidden="true">&rarr;</li>
      <li>
        <a href="/courses/{data.course.slug}" class="text-primary-600 dark:text-primary-200 block">
          {data.course.title}
        </a>
      </li>
    </ol>
  </nav>
  <hgroup class="space-y-2">
    <h1 class="text-4xl font-bold">{data.title}</h1>
  </hgroup>

  <div data-content-document>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html data.contentHtml}
  </div>

  {#if prevLesson || nextLesson}
    <nav aria-label="Lesson navigation" class="flex justify-between gap-4">
      <div>
        {#if prevLesson}
          <a
            rel="prev"
            href="/courses/{data.course.slug}/{prevLesson.slug}"
            class="text-primary-600 dark:text-primary-200 flex flex-col"
          >
            <span class="text-xs text-slate-500 dark:text-gray-400">Previous</span>
            <span>{prevLesson.title}</span>
          </a>
        {/if}
      </div>
      <div class="text-right">
        {#if nextLesson}
          <a
            rel="next"
            href="/courses/{data.course.slug}/{nextLesson.slug}"
            class="text-primary-600 dark:text-primary-200 flex flex-col"
          >
            <span class="text-xs text-slate-500 dark:text-gray-400">Next</span>
            <span>{nextLesson.title}</span>
          </a>
        {/if}
      </div>
    </nav>
  {/if}

  {#if data.modified}
    <p class="my-6 text-right text-sm text-slate-500 dark:text-gray-400">
      Last modified on <Date date={data.modified} />.
    </p>
  {/if}
</div>

<PullRequest repositoryPath={data.sourcePath} />
