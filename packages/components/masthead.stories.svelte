<script lang="ts" module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import Masthead from './masthead.svelte';

  const { Story } = defineMeta({ title: 'Masthead', component: Masthead, tags: ['autodocs'] });
</script>

<Story name="Home" args={{ title: 'Steve Kinney', home: true }} />

<Story name="Short title" args={{ title: 'Writing' }} />

<Story name="Medium title" args={{ title: 'Self-Testing AI' }} />

<Story
  name="Long title"
  args={{ title: 'Playwright vs. Chrome DevTools MCP: Driving vs. Debugging' }}
/>
