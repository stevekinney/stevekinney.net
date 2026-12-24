<script lang="ts" module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import Abstract from './abstract.svelte';

  const { Story } = defineMeta({ title: 'Abstract', component: Abstract, tags: ['autodocs'] });
</script>

<Story
  name="Lesson"
  args={{
    label: 'About this lesson',
    text: 'How OpenClaw decides what your agent may do, plus running the security audit.',
  }}
/>
