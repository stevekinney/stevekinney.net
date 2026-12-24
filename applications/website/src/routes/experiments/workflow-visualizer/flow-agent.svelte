<script lang="ts">
  import { Bot } from '@lucide/svelte';

  import FlowRow from './flow-row.svelte';
  import FlowText from './flow-text.svelte';
  import type { AgentStep } from './workflow-model';

  type Props = {
    step: AgentStep;
    /** True when this agent's line is the one selected in the script. */
    selected: boolean;
    /** True when copies of it run at the same time, so it's drawn as a stack. */
    many: boolean;
    onReveal: (line: number) => void;
  };

  const { step, selected, many, onReveal }: Props = $props();

  const schemaShape = $derived.by(() => {
    const { schema } = step;
    if (!schema) return null;
    if (!schema.readable) return schema.text;

    const names = schema.properties.map(({ name, required }) => (required ? name : `${name}?`));

    return names.length > 0 ? `{ ${names.join(', ')} }` : '{}';
  });

  const details = $derived(
    [
      { name: 'model', value: step.model },
      { name: 'type', value: step.agentType },
      { name: 'isolation', value: step.isolation },
      { name: 'effort', value: step.effort },
      { name: 'phase', value: step.phase },
      { name: 'returns', value: schemaShape ? { text: schemaShape, dynamic: false } : null },
      { name: 'saved as', value: step.result ? { text: step.result, dynamic: false } : null },
    ].flatMap(({ name, value }) => (value ? [{ name, ...value }] : [])),
  );
</script>

<button
  type="button"
  data-testid="agent-node"
  data-line={step.line}
  aria-current={selected ? 'true' : undefined}
  onclick={() => onReveal(step.line)}
  class={{ selected, many }}
>
  <FlowRow icon={Bot} line={step.line} linked>
    {#snippet title()}
      <strong><span class="sr-only">Agent: </span><FlowText text={step.title} /></strong>
    {/snippet}
    {#if step.hasLabel && step.prompt && step.prompt !== step.title}
      <span class="block"><FlowText text={step.prompt} /></span>
    {/if}
    {#if details.length > 0}
      <span class="details">
        {#each details as { name, text, dynamic } (name)}
          <span>
            <span class="quiet">{name}</span>
            <code>{text}</code>
            {#if dynamic}<span class="quiet">at run time</span>{/if}
          </span>
        {/each}
      </span>
    {/if}
    {#if step.unreadOptions}
      <span class="quiet block">Some options are set only when it runs.</span>
    {/if}
  </FlowRow>
</button>

<style>
  button {
    --stack: var(--ink);

    display: block;
    width: 100%;
    padding: 12px calc(var(--flow-inset) - 1.5px) 13px;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    background: var(--paper);
    border: 1.5px solid var(--stack);
  }

  button:hover {
    --stack: var(--flow-accent);
  }

  .selected {
    --stack: var(--flow-accent);

    box-shadow: 0 0 0 1.5px var(--stack);
  }

  /* Two more cards behind this one: copies of the agent run at the same time. */
  .many {
    margin-bottom: 18px;
    box-shadow:
      0 0 0 var(--ring, 0) var(--stack),
      0 13px 0 -7px var(--paper),
      0 13px 0 -5.5px var(--stack),
      0 25px 0 -13px var(--paper),
      0 25px 0 -11.5px var(--stack);
  }

  .many.selected {
    --ring: 1.5px;
  }

  .details {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 18px;
    margin-top: 6px;
    font-size: 14px;
  }

  .details > span {
    min-width: 0;
  }

  .quiet {
    color: var(--soft);
  }

  code {
    font-size: 13px;
    overflow-wrap: anywhere;
  }
</style>
