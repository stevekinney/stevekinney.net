<script lang="ts">
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';

  import { checksVerdict } from './checks-headline';
  import type { WorkflowCheck } from './workflow-model';

  type Props = {
    checks: readonly WorkflowCheck[];
    /** True while an edit hasn't been checked yet. */
    checking: boolean;
    /** False when the diagram has nothing to draw, so the script would run and do nothing. */
    hasSteps: boolean;
    onReveal: (line: number) => void;
  };

  const { checks, checking, hasSteps, onReveal }: Props = $props();

  const verdict = $derived(checksVerdict(checks, checking, hasSteps));
</script>

<VerdictPanel {verdict} label="Checks" busy={checking}>
  {#if checks.length > 0}
    <ul data-testid="checks" class="space-y-1.5 text-base">
      {#each checks as check, index (index)}
        <li
          class={[
            'flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]',
            check.severity === 'error'
              ? 'text-red-800 dark:text-red-300'
              : 'text-amber-900 dark:text-amber-200',
          ]}
        >
          <span class="min-w-0 flex-1">
            <span class="font-semibold">{check.severity === 'error' ? 'Error' : 'Warning'}:</span>
            <CodeText text={check.message} />
          </span>
          {#if check.line !== null}
            {@const line = check.line}
            <button
              type="button"
              onclick={() => onReveal(line)}
              class="focus-visible:outline-primary-600 cursor-pointer text-xs whitespace-nowrap underline underline-offset-2 focus-visible:outline-2"
            >
              Show line {line}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if hasSteps && !checking && !checks.some(({ severity }) => severity === 'error')}
    <a
      href="#codex-export-heading"
      class="text-primary-700 dark:text-primary-300 underline underline-offset-2"
      >Open the Codex converter</a
    >
  {/if}
</VerdictPanel>
