<script lang="ts">
  import PasteBox from '$lib/experiments/paste-box.svelte';

  import { parseContextReadout } from './context-readout';
  import type { ContextReadout } from './context-readout';
  import { codeClasses } from './field-styles';

  type Props = {
    /** Nothing works until the page has mounted. */
    disabled: boolean;
    onReadout: (readout: ContextReadout) => void;
  };

  const { disabled, onReadout }: Props = $props();

  let problem = $state<string | null>(null);
  let status = $state<string | null>(null);

  /** The text stays in the box either way, so the numbers it gave can be checked against it. */
  const apply = (text: string): boolean => {
    status = null;
    problem = null;

    const result = parseContextReadout(text);

    if (!result.ok) {
      problem = result.error;

      return false;
    }

    onReadout(result.readout);
    status = result.readout.summary;

    return false;
  };
</script>

<PasteBox
  id="context-readout"
  label="Or paste what /context prints"
  action="Use these numbers"
  onSubmit={apply}
  message={status}
  error={problem}
  {disabled}
  class="max-w-3xl"
>
  {#snippet help()}
    Run <code class={codeClasses}>/context</code> in Claude Code and paste all of it. It fills in Context
    now and the baseline prefix.
  {/snippet}
</PasteBox>
