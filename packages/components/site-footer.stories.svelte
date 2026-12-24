<script lang="ts" module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import SiteFooter from './site-footer.svelte';

  const { Story } = defineMeta({
    title: 'Site footer',
    component: SiteFooter,
    tags: ['autodocs'],
  });
</script>

<Story name="Default" />
