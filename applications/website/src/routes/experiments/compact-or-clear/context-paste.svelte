<script lang="ts">
  import Button from '$lib/components/button';

  import { parseContextReadout } from './context-readout';
  import type { ContextReadout } from './context-readout';
  import { bodyClasses, codeClasses, fieldClasses, labelClasses } from './field-styles';

  type Props = {
    /** Nothing works until the page has mounted. */
    disabled: boolean;
    onReadout: (readout: ContextReadout) => void;
  };

  const { disabled, onReadout }: Props = $props();

  let text = $state('');
  let problem = $state<string | null>(null);
  let status = $state<string | null>(null);

  const apply = (): void => {
    status = null;
    problem = null;

    const result = parseContextReadout(text);

    if (!result.ok) {
      problem = result.error;

      return;
    }

    onReadout(result.readout);
    status = result.readout.summary;
  };
</script>

<div class="space-y-2">
  <label for="context-readout" class={labelClasses}>Or paste what /context prints</label>
  <p id="context-readout-hint" class={bodyClasses}>
    Run <code class={codeClasses}>/context</code> in Claude Code and paste all of it. It fills in Context
    now and the baseline prefix. Nothing leaves this tab.
  </p>
  <textarea
    id="context-readout"
    bind:value={text}
    rows="5"
    spellcheck="false"
    autocomplete="off"
    aria-describedby="context-readout-hint"
    aria-invalid={problem ? 'true' : undefined}
    class="{fieldClasses} w-full font-mono text-sm"></textarea>
  <div class="flex flex-wrap items-center gap-3">
    <Button variant="secondary" {disabled} onclick={apply}>Use these numbers</Button>
  </div>
  <p role="status" aria-live="polite" class={bodyClasses}>{status ?? ''}</p>
  {#if problem}
    <p role="alert" class="text-sm text-red-700 dark:text-red-400">{problem}</p>
  {/if}
</div>
