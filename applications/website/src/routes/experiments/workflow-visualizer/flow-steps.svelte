<script lang="ts">
  import {
    ArrowDown,
    Braces,
    Flag,
    GitFork,
    Layers,
    MessageSquareText,
    Repeat,
    Rows3,
    ShieldAlert,
    Split,
    SquareFunction,
    Workflow,
  } from '@lucide/svelte';

  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';

  import FlowAgent from './flow-agent.svelte';
  import FlowRow from './flow-row.svelte';
  import FlowSteps from './flow-steps.svelte';
  import FlowText from './flow-text.svelte';
  import { codeLines, forOfParts, itemName } from './step-wording';
  import type { BranchArm, ParallelStep, Step } from './workflow-model';

  type Props = {
    steps: readonly Step[];
    /** The script line selected from the diagram, so its agents stand out. */
    selectedLine: number | null;
    /** The steps that show their explanation, so each one is said once. */
    explained: ReadonlySet<string>;
    onReveal: (line: number) => void;
    /** What to say when a branch, stage, or block has nothing in it. */
    empty?: string;
    /** How many panels these steps are inside. Each panel is a different shade from its own. */
    depth?: number;
    /** True when these steps run for several items at the same time. */
    many?: boolean;
  };

  const {
    steps,
    selectedLine,
    explained,
    onReveal,
    empty = 'Nothing runs here.',
    depth = 0,
    many = false,
  }: Props = $props();

  const shared = $derived({ selectedLine, explained, onReveal });
  const panel = $derived(['panel', depth % 2 === 0 ? 'light-panel' : 'dark-panel']);

  const armTitle = (arm: BranchArm): string => {
    switch (arm.kind) {
      case 'if':
        return 'If';
      case 'else if':
        return 'Otherwise, if';
      case 'case':
        return 'Case';
      case 'else':
      case 'default':
        return 'Otherwise';
    }
  };

  const plural = (count: number, noun: string, nouns = `${noun}s`): string =>
    `${count.toLocaleString('en-US')} ${count === 1 ? noun : nouns}`;

  const parallelTitle = (step: ParallelStep): string => {
    const count = step.branches.length;
    if (step.via === 'Promise.all') return `Wait for ${plural(count, 'promise')} started together`;
    if (count < 2) return `Run ${plural(count, 'branch', 'branches')}, then wait for it`;

    return `Run ${plural(count, 'branch', 'branches')} at once, then wait for ${count === 2 ? 'both' : 'all'}`;
  };

  /** Splits code before each `.method(`, where a line that doesn't fit can break. */
  const beforeCalls = (code: string): string[] => code.split(/(?=\??\.[\w$]+\()/);

  /** Branches that are one agent each speak for themselves. Longer ones need a name. */
  const nameBranches = (step: ParallelStep): boolean =>
    step.branches.some(({ steps: [first, ...rest] }) => first?.kind !== 'agent' || rest.length > 0);
</script>

{#snippet savedAs(result: string | null)}
  {#if result}
    <span class="note">Saved as <code>{result}</code></span>
  {/if}
{/snippet}

{#snippet arrow()}
  <ArrowDown aria-hidden="true" class="flow-arrow" />
{/snippet}

{#if steps.length === 0}
  <p class="note" class:loose={depth === 0}>{empty}</p>
{:else}
  <ol>
    {#each steps as step, index (step.id)}
      <li class:loose={depth === 0}>
        {#if index > 0 && step.kind !== 'phase'}{@render arrow()}{/if}

        {#if step.kind === 'agent'}
          <FlowAgent {step} {many} selected={selectedLine === step.line} {onReveal} />
        {:else if step.kind === 'phase'}
          <section data-testid="phase" aria-labelledby="{step.id}-title" class="phase">
            <span class="line-number"><span class="sr-only">Line </span>{step.line}</span>
            <h3 id="{step.id}-title" class="title">
              {#if step.dynamic}<code>{step.title}</code>{:else}{step.title}{/if}
            </h3>
            {#if step.detail}<p>{step.detail}</p>{/if}
            <div class="phase-steps">
              <FlowSteps
                steps={step.steps}
                {...shared}
                {depth}
                {many}
                empty="Nothing runs in this phase."
              />
            </div>
          </section>
        {:else if step.kind === 'parallel'}
          <div class={panel}>
            <FlowRow icon={GitFork} line={step.line}>
              {#snippet title()}<strong>{parallelTitle(step)}</strong>{/snippet}
              {@render savedAs(step.result)}
            </FlowRow>
            <ul>
              {#each step.branches as branch, branchIndex (branch.id)}
                <li>
                  {#if nameBranches(step)}
                    <p class="part">Branch {branchIndex + 1}</p>
                  {/if}
                  <FlowSteps steps={branch.steps} {...shared} depth={depth + 1} {many} />
                </li>
              {/each}
            </ul>
          </div>
        {:else if step.kind === 'fan-out'}
          <div data-testid="fan-out" class={panel}>
            <FlowRow icon={Layers} line={step.line}>
              {#snippet title()}
                <strong>Once for each {itemName(step.item)} in</strong>
                <code>{step.over || '…'}</code>
              {/snippet}
              {#if explained.has(step.id)}
                <span class="note">
                  {#if step.via === 'parallel'}
                    Runs them together, then waits for all. One that throws comes back as
                    <code>null</code>.
                  {:else}
                    Starts them all together.
                  {/if}
                </span>
              {/if}
              {@render savedAs(step.result)}
            </FlowRow>
            <div class="inside">
              <FlowSteps
                steps={step.branch}
                {...shared}
                depth={depth + 1}
                many
                empty="The work for each item is built elsewhere in the script."
              />
            </div>
          </div>
        {:else if step.kind === 'pipeline'}
          <div data-testid="pipeline" class={panel}>
            <FlowRow icon={Rows3} line={step.line}>
              {#snippet title()}
                <strong>Once for each {itemName(step.stages[0]?.parameters ?? null)} in</strong>
                <code>{step.over || '…'}</code>
              {/snippet}
              {#if explained.has(step.id)}
                <span class="note">
                  Each one moves to the next stage as soon as it’s ready. If a stage throws, that
                  one becomes <code>null</code>.
                </span>
              {/if}
              {@render savedAs(step.result)}
            </FlowRow>
            <ol class="inside">
              {#each step.stages as stage, stageIndex (stage.id)}
                <li>
                  {#if stageIndex > 0}{@render arrow()}{/if}
                  <p class="part">Stage {stageIndex + 1}</p>
                  <FlowSteps
                    steps={stage.steps}
                    {...shared}
                    depth={depth + 1}
                    many
                    empty="Plain code, no agents."
                  />
                </li>
              {/each}
            </ol>
          </div>
        {:else if step.kind === 'branch'}
          <div class={panel}>
            <FlowRow icon={Split} line={step.line}>
              {#snippet title()}
                {#if step.subject}
                  <strong>Switch on</strong> <code>{step.subject}</code>
                {:else}
                  <strong>If</strong> <code>{step.arms[0]?.test}</code>
                {/if}
              {/snippet}
            </FlowRow>
            <ul class="arms">
              {#each step.arms as arm, armIndex (arm.id)}
                <li>
                  {#if step.subject || armIndex > 0}
                    <p class="part">
                      {armTitle(arm)}
                      {#if arm.test}<code>{arm.test}</code>{/if}
                    </p>
                  {/if}
                  <div class="arm">
                    <FlowSteps steps={arm.steps} {...shared} depth={depth + 1} {many} />
                  </div>
                </li>
              {/each}
            </ul>
            {#if explained.has(step.id)}
              <p class="note after">Otherwise, carry on below.</p>
            {/if}
          </div>
        {:else if step.kind === 'loop'}
          {@const each = forOfParts(step.header)}
          <div data-testid="loop" class={panel}>
            <FlowRow icon={Repeat} line={step.line}>
              {#snippet title()}
                {#if each}
                  <strong>One at a time, for each {each.item} in</strong> <code>{each.list}</code>
                {:else}
                  <strong>Repeat</strong> <code>{step.header}</code>
                {/if}
              {/snippet}
            </FlowRow>
            <div class="inside">
              <FlowSteps steps={step.steps} {...shared} depth={depth + 1} {many} />
            </div>
          </div>
        {:else if step.kind === 'try'}
          <div class={panel}>
            <FlowRow icon={ShieldAlert} line={step.line}>
              {#snippet title()}<strong>Try</strong>{/snippet}
            </FlowRow>
            <div class="arms">
              <div class="arm">
                <FlowSteps steps={step.steps} {...shared} depth={depth + 1} {many} />
              </div>
              {#if step.handler}
                <div>
                  <p class="part">
                    If it throws
                    {#if step.handler.parameter}<code>{step.handler.parameter}</code>{/if}
                  </p>
                  <div class="arm">
                    <FlowSteps steps={step.handler.steps} {...shared} depth={depth + 1} {many} />
                  </div>
                </div>
              {/if}
              {#if step.finalizer}
                <div>
                  <p class="part">Finally</p>
                  <div class="arm">
                    <FlowSteps steps={step.finalizer} {...shared} depth={depth + 1} {many} />
                  </div>
                </div>
              {/if}
            </div>
          </div>
        {:else if step.kind === 'helper'}
          <div data-testid="helper" class={panel}>
            <FlowRow icon={SquareFunction} line={step.line}>
              {#snippet title()}<strong>Calls</strong> <code>{step.name}()</code>{/snippet}
              <span class="note">Defined on line {step.definedOn}</span>
              {@render savedAs(step.result)}
              {#if step.status === 'recursive'}
                <span class="note">It calls itself here. Its steps are shown once, above.</span>
              {:else if step.status === 'limit'}
                <span class="note">
                  Not expanded: the diagram has already drawn as many helper calls as it will.
                </span>
              {/if}
            </FlowRow>
            {#if step.status === 'expanded'}
              <div class="inside">
                <FlowSteps steps={step.steps} {...shared} depth={depth + 1} {many} />
              </div>
            {/if}
          </div>
        {:else}
          <div class="plain">
            {#if step.kind === 'workflow'}
              <FlowRow icon={Workflow} line={step.line}>
                {#snippet title()}
                  <strong>Runs the workflow</strong> <code>{step.reference}</code>
                {/snippet}
                {#if explained.has(step.id)}
                  <span class="note">Its own agents run inside this one, one level deep.</span>
                {/if}
                {@render savedAs(step.result)}
              </FlowRow>
            {:else if step.kind === 'log'}
              <FlowRow icon={MessageSquareText} line={step.line}>
                {#snippet title()}
                  <span class="sr-only">Log: </span><FlowText text={step.message} />
                {/snippet}
              </FlowRow>
            {:else if step.kind === 'return'}
              <FlowRow icon={Flag} line={step.line}>
                {#snippet title()}<strong>Returns</strong>{/snippet}
                {#if step.expression}<code>{step.expression}</code>{:else}Nothing.{/if}
              </FlowRow>
            {:else}
              {@const lines = codeLines(step.statements)}
              <div data-testid="code-step" class="code" class:muted={step.muted}>
                <FlowRow icon={Braces} line={step.line}>
                  {#snippet title()}
                    <span class="sr-only">Code: </span>
                    {#each lines.slice(0, 3) as text, lineIndex (lineIndex)}
                      <code class="statement"
                        >{#each beforeCalls(text) as part, partIndex (partIndex)}<wbr
                          />{part}{/each}</code
                      >
                    {/each}
                    {#if lines.length > 3}
                      <span class="note">and {plural(lines.length - 3, 'more statement')}</span>
                    {/if}
                  {/snippet}
                  {#if step.note}
                    <span class="warning"><CodeText text={step.note} /></span>
                  {/if}
                </FlowRow>
              </div>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
{/if}

<style>
  .panel {
    padding: var(--flow-inset);
  }

  .light-panel {
    background: var(--flow-panel);
  }

  .dark-panel {
    background: var(--flow-panel-inner);
  }

  .panel > ul,
  .inside,
  .arms {
    display: grid;
    gap: 12px;
    margin-top: 12px;
  }

  .inside {
    gap: 0;
  }

  .arms {
    gap: 18px;
  }

  /* What a branch runs sits under its condition's words, not beside its icon. */
  .arm {
    padding-left: 34px;
  }

  li,
  .arms > * {
    min-width: 0;
  }

  /* Outside a panel, plain rows line up with what's inside the boxes around them. */
  .loose > .plain,
  p.loose {
    padding-inline: var(--flow-inset);
  }

  li > :global(.flow-arrow) {
    display: block;
    width: 20px;
    height: 20px;
    margin: 5px 0 5px 1px;
    color: var(--color-slate-500);
  }

  .loose > :global(.flow-arrow) {
    margin-left: calc(var(--flow-inset) + 1px);
  }

  .phase {
    margin-top: 38px;
  }

  li:first-child > .phase {
    margin-top: 0;
  }

  h3 {
    font-size: 30px;
    overflow-wrap: anywhere;
  }

  .phase > .line-number {
    margin-top: 9px;
  }

  .phase > p {
    margin-top: 2px;
    color: var(--soft);
  }

  .phase-steps {
    margin-top: 16px;
  }

  .part {
    margin-bottom: 8px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .note {
    display: block;
    margin-top: 4px;
    color: var(--soft);
  }

  .after {
    margin-top: 12px;
  }

  .warning {
    display: block;
    margin-top: 4px;
    color: var(--color-amber-800);
  }

  code {
    font-size: 14px;
    font-weight: 400;
    overflow-wrap: break-word;
  }

  .statement {
    display: block;
    padding-left: 1.5em;
    font-size: 13px;
    text-indent: -1.5em;
  }

  .muted .statement {
    color: var(--soft);
  }

  @container (max-width: 480px) {
    .arm {
      padding-left: 29px;
    }
  }

  @media (prefers-color-scheme: dark) {
    .warning {
      color: var(--color-amber-300);
    }

    li > :global(.flow-arrow) {
      color: var(--color-slate-400);
    }
  }
</style>
