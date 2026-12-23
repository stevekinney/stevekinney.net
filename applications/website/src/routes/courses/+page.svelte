<script lang="ts">
  import { addAffiliateParameters } from '@stevekinney/utilities/affiliate-url';

  import Masthead from '$lib/components/masthead.svelte';
  import Plates from '$lib/components/plates.svelte';
  import RecordingList from '$lib/components/recording-list.svelte';
  import SEO from '$lib/components/seo.svelte';
  import coursesData from '$lib/courses.toml';
  import type { Recording } from '$lib/recording-types';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const recordings = coursesData.recording as Recording[];

  const { data } = $props();

  const walkthroughs = $derived(
    data.walkthroughs.map(({ path, title, description }) => ({ href: path, title, description })),
  );

  const jsonLd = buildBreadcrumbSchema([{ name: 'Courses', url: `${url}/courses` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title="Courses" />

<section class="pt-6 min-[900px]:pt-11" aria-labelledby="walkthroughs-heading">
  <h2 id="walkthroughs-heading" class="title-section pb-[26px]">Full Course Walkthroughs</h2>
  <Plates items={walkthroughs} columns={3} level={3} />
</section>

<section class="pt-19" aria-labelledby="recordings-heading">
  <h2 id="recordings-heading" class="title-section pb-[26px]">Recordings</h2>
  <p class="max-w-[820px] pb-[34px] text-[19px] leading-[30px]">
    I am lucky enough to teach a bunch of courses with my friends at <a
      class="underlined"
      href={addAffiliateParameters('https://master.dev/')}>Master.dev</a
    >. We've been working together since 2016. Before I was a teacher, I was a customer back when I
    was learning the ropes. I can't recommend them highly enough. Below, I've listed out the courses
    that I've taught over the last few years. You can find the most up-to-date list
    <a class="underlined" href={addAffiliateParameters('https://master.dev/teachers/steve-kinney/')}
      >here</a
    >.
  </p>
  <RecordingList {recordings} />
</section>
