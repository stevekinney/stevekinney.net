<script lang="ts">
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';

  import { answerFor } from './answer';
  import type { Comparison } from './compare';
  import { formatNumber, intervalDecimals } from './display';

  type Props = { comparison: Comparison; testId?: string; label?: string };

  const { comparison, testId = 'verdict', label = 'Answer' }: Props = $props();

  const answer = $derived(answerFor(comparison));
  const decimals = $derived(intervalDecimals(comparison.test.lower, comparison.test.upper));
</script>

<!-- The wrapper carries the statistical verdict for specs; the panel carries the words. -->
<div data-testid="{testId}-result" data-verdict={comparison.kind}>
  <VerdictPanel verdict={answer} {label} {testId}>
    <p
      class="text-base text-slate-700 tabular-nums dark:text-slate-300"
      data-testid="{testId}-interval"
    >
      A − B: {formatNumber(comparison.test.difference, decimals)} minutes, 95% interval [{formatNumber(
        comparison.test.lower,
        decimals,
      )}, {formatNumber(comparison.test.upper, decimals)}].
    </p>
  </VerdictPanel>
</div>
