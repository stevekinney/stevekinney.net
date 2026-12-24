<script lang="ts">
  import type { ExtendElement } from './component.types';

  import formatDate, { toISODate } from '$lib/format-date';

  type Props = ExtendElement<
    'time',
    {
      date: Date | string;
      /** Shortens the month's name, for a list with little room. */
      short?: boolean;
    }
  >;

  const { date, short = false, class: className = '', ...props }: Props = $props();
</script>

<time datetime={toISODate(date)} class={className} {...props}>
  {formatDate(date, { short })}
</time>
