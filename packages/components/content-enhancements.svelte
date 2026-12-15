<script lang="ts">
  import { base } from '$app/paths';
  import buildHash from 'virtual:content-enhancements-build-hash';

  const contentEnhancementsUrl = `${base}/generated/content-enhancements/content-enhancements.js?v=${buildHash}`;
</script>

<svelte:head>
  <script type="module" src={contentEnhancementsUrl}></script>
</svelte:head>
