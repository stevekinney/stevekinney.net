<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import Plates from '$lib/components/plates.svelte';
  import ProjectLinks from '$lib/components/project-links.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const items = $derived(
    data.projects.map((project) => ({
      href: project.path,
      title: project.name,
      description: project.description,
      project,
    })),
  );

  const jsonLd = buildBreadcrumbSchema([{ name: 'Projects', url: `${url}/projects` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title="Projects" />

<div class="pt-6 min-[900px]:pt-11">
  <p class="introduction pb-12">{data.description}</p>
  <Plates {items}>
    {#snippet details({ project })}
      <ProjectLinks {project} />
    {/snippet}
  </Plates>
</div>
