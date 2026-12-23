<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import Plates from '$lib/components/plates.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([{ name: 'Experiments', url: `${url}/experiments` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title="Experiments" />

<div class="pt-6 min-[900px]:pt-11">
  <p class="introduction pb-12">{data.description}</p>
  <Plates items={data.experiments} />
</div>
