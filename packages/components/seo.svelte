<script lang="ts">
  import { page } from '$app/state';
  import { dev } from '$app/environment';
  import { formatPageTitle } from '$lib/format-page-title';
  import { describedByPath, markdownTwinPath } from '@stevekinney/utilities/agent-text-paths';
  import {
    author,
    language,
    title as siteTitle,
    url as siteUrl,
  } from '@stevekinney/utilities/metadata';
  import { normalizeOpenGraphPath } from '$lib/og/paths';
  import {
    buildOpenGraphHash,
    getOpenGraphImagePath,
  } from '@stevekinney/utilities/open-graph-hash';
  import type { Snippet } from 'svelte';
  import { serializeJsonLd } from '$lib/structured-data';

  // Keep production social previews canonical while preserving local dev previews.
  const baseUrl = dev ? page.url.origin : siteUrl;

  type SEOProps = {
    title: string;
    description: string;
    date?: Date | string;
    modified?: Date | string;
    children?: Snippet;
    type?: 'website' | 'article';
    twitterCard?: 'summary' | 'summary_large_image';
    twitterCreator?: string;
    jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  };

  const {
    title,
    description,
    date,
    modified,
    children,
    type = 'website',
    twitterCard = 'summary_large_image',
    twitterCreator = '@stevekinney',
    jsonLd,
  }: SEOProps = $props();

  const jsonLdScript = $derived.by(() => {
    if (!jsonLd) return '';
    const data = Array.isArray(jsonLd)
      ? { '@context': 'https://schema.org', '@graph': jsonLd }
      : { '@context': 'https://schema.org', ...jsonLd };
    return '<script type="application/ld+json">' + serializeJsonLd(data) + '</' + 'script>';
  });

  const formattedTitle = $derived(formatPageTitle(title));
  // Use the canonical origin so that preview builds don't bake localhost into canonical/og:url/twitter:url.
  // Canonical URLs intentionally omit the query string: it would create duplicate-content signals, and
  // reading page.url.search is forbidden during prerendering (it crashes the prerender of csr=false pages).
  const currentUrl = $derived(`${baseUrl}${page.url.pathname}`);

  // Vite injects the digest of the template, fonts, and renderer. Storybook
  // builds without it, and has no images to point at either.
  const renderDigest =
    typeof __OPEN_GRAPH_RENDER_DIGEST__ === 'string' ? __OPEN_GRAPH_RENDER_DIGEST__ : 'development';

  // The generator names each image file with this same hash of the same title
  // and description, so the `?v=` value changes exactly when the image does.
  const perRouteHash = $derived(buildOpenGraphHash(renderDigest, { title, description }));

  const normalizedPath = $derived(normalizeOpenGraphPath(page.url.pathname));

  const image = $derived(`${baseUrl}${getOpenGraphImagePath(normalizedPath)}?v=${perRouteHash}`);

  const dateIso = $derived(date ? new Date(date).toISOString() : undefined);
  const modifiedIso = $derived(modified ? new Date(modified).toISOString() : undefined);
  // llms.txt version 2: the page's Markdown twin, and the llms.txt that describes the page.
  const markdownTwin = $derived(markdownTwinPath(page.url.pathname));
  const describedBy = $derived(describedByPath(page.url.pathname));
</script>

<svelte:head>
  <!-- LinkedIn's scraper may return a partial page. Keep its share metadata first. -->
  <meta property="og:title" content={formattedTitle} name="title" />
  <meta property="og:description" content={description} name="description" />
  <meta property="og:image" content={image} name="image" />

  <title>{formattedTitle}</title>
  <link rel="canonical" href={currentUrl} />
  <link
    rel="alternate"
    type="application/atom+xml"
    title="Steve Kinney's Writing"
    href="/writing/rss"
  />
  <link rel="alternate" type="text/markdown" title="Markdown version" href={markdownTwin} />
  <link rel="describedby" type="text/plain" title="llms.txt" href={describedBy} />

  <meta name="robots" content="index, follow" />
  <meta name="author" content={author} />

  <!-- Open Graph / Facebook -->
  <meta property="og:type" content={type} />
  <meta property="og:url" content={currentUrl} />
  <meta property="og:site_name" content={siteTitle} />
  <meta property="og:locale" content={language.replace('-', '_')} />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={formattedTitle} />

  <!-- Twitter -->
  <meta name="twitter:card" content={twitterCard} />
  <meta name="twitter:url" content={currentUrl} />
  <meta name="twitter:title" content={formattedTitle} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:creator" content={twitterCreator} />
  <meta name="twitter:image" content={image} />
  <meta name="twitter:image:alt" content={formattedTitle} />

  <!-- Publication dates for SEO and social sharing -->
  {#if dateIso}
    <meta name="date" content={dateIso} />
    <meta property="article:published_time" content={dateIso} />
  {/if}

  {#if modifiedIso}
    <meta name="last-modified" content={modifiedIso} />
    <meta property="article:modified_time" content={modifiedIso} />
  {/if}

  <!-- Structured Data -->
  {#if jsonLdScript}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html jsonLdScript}
  {/if}

  <!-- Additional tags from parent component -->
  {#if children}
    {@render children()}
  {/if}
</svelte:head>
