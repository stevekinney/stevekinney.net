<script lang="ts">
  import { page } from '$app/state';
  import CourseLessons from '$lib/course-lessons.svelte';
  import type { Snippet } from 'svelte';
  import type { LayoutData } from './$types';

  const { children, data }: { children: Snippet; data: LayoutData } = $props();
</script>

{@render children()}

{#if data.contents?.section.length}
  <CourseLessons
    contents={data.contents}
    courseSlug={data.course.slug}
    currentPath={page.url.pathname}
    title={page.params.lesson ? 'Every Lesson' : 'Lessons'}
  />
{/if}
