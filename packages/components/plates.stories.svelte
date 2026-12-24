<script lang="ts" module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import Plates from './plates.svelte';

  const items = [
    { href: '#agent', title: 'Agent Editor', description: 'Write or load a subagent definition.' },
    { href: '#skill', title: 'Skill Editor', description: 'Write or load a `SKILL.md`.' },
    { href: '#hook', title: 'Hook Explorer', description: 'See what every hook event receives.' },
  ];

  const { Story } = defineMeta({
    title: 'Plates',
    component: Plates,
    tags: ['autodocs'],
    args: { items },
  });
</script>

<Story name="Two columns" args={{ columns: 2 }} />

<Story name="Three columns" args={{ columns: 3 }} />
