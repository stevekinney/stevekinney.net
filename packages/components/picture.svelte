<script lang="ts">
  import { pictures } from '@stevekinney/utilities/pictures';
  import type { PictureName } from '@stevekinney/utilities/pictures';

  type Props = {
    name: PictureName;
    class?: string;
  };

  const { name, class: className = '' }: Props = $props();
</script>

<svg class={['picture', className]} viewBox="0 0 48 48" aria-hidden="true">
  {#each pictures[name] as shape, index (index)}
    <path
      class={shape.kind}
      d={shape.path}
      stroke-width={'width' in shape ? shape.width : undefined}
    />
  {/each}
</svg>

<style>
  .picture {
    overflow: visible;
    fill: currentcolor;
  }

  .off {
    fill: var(--paper);
  }

  .line,
  .cut {
    fill: none;
    stroke: currentcolor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .cut {
    stroke: var(--paper);
  }
</style>
