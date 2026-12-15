<script lang="ts">
  import { ShieldCheck } from '@lucide/svelte';
  import { onMount, tick, untrack } from 'svelte';

  import Button from '$lib/components/button';
  import SEO from '$lib/components/seo.svelte';
  import CodeText from '$lib/experiments/editor-fields/code-text.svelte';
  import { toggleOption, toggleTrack } from '$lib/experiments/toggle-styles';
  import TargetToggle from '$lib/experiments/editor-fields/target-toggle.svelte';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import VerdictPanel from '$lib/experiments/verdict-panel.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import { url } from '@stevekinney/utilities/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';
  import Disclosure from '$lib/experiments/disclosure.svelte';

  import type { CheckResult, PayloadKind } from './check';
  import { buildCheckVerdict } from './check-verdict';
  import { experiment } from './experiment';
  import { createDraftStore } from './draft-store';
  import {
    eventDocumentation,
    exitCodes,
    factsFor,
    ignoresCommandOutput,
    groups,
    toolLabels,
    documentationCheckedOn,
  } from './facts';
  import type { Tool } from './facts';
  import FieldTree from './field-tree.svelte';
  import { cleanPayload, detectEvent } from './pasted-payload';
  import SampleBlock from './sample-block.svelte';
  import type { EventShape } from './shapes';
  import { applyToolExample, toolExamplesFor } from './tool-examples';

  type Checker = typeof import('./check');

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/hook-explorer` },
  ]);

  const defaultEvent = 'PreToolUse';

  const notes: Record<string, string> = {
    tool_input: 'Its shape depends on the tool.',
    tool_response: 'Its shape depends on the tool.',
  };

  let tool = $state<Tool>('claude');
  let selected = $state(defaultEvent);
  let filter = $state('');
  let kind = $state<PayloadKind>('input');
  let interactive = $state(false);
  let checker = $state.raw<Checker | null>(null);
  let checkerFailed = $state(false);
  let checking = $state(false);
  let result = $state.raw<CheckResult | null>(null);

  const shapes = $derived(data.shapes[tool]);
  const otherTool = $derived<Tool>(tool === 'claude' ? 'codex' : 'claude');

  const eventIn = (which: Tool, name: string): EventShape | undefined =>
    data.shapes[which].events.find((event) => event.name === name);

  const sampleFor = (which: Tool, name: string, payload: PayloadKind): string => {
    const event = eventIn(which, name);
    if (!event) return '';

    return payload === 'input' ? event.sampleInput : event.sampleOutput;
  };

  const drafts = createDraftStore(sampleFor);
  let draft = $state(untrack(() => sampleFor('claude', defaultEvent, 'input')));
  let status = $state('');
  let startMessage = $state<string | null>(null);
  let exampleError = $state(false);

  const event = $derived(eventIn(tool, selected) ?? shapes.events[0]);
  const fact = $derived(event ? factsFor[tool][event.name] : undefined);
  const inOther = $derived(event ? eventIn(otherTool, event.name) !== undefined : false);
  const comparison = $derived(event ? data.shapes.comparisons[event.name] : undefined);

  const checkVerdict = $derived(
    buildCheckVerdict({ tool, event: event?.name ?? selected, kind }, result),
  );
  const toolExamples = $derived(
    kind === 'input' && event?.input.some((field) => field.name === 'tool_input')
      ? toolExamplesFor[tool]
      : [],
  );
  const detectedEvent = $derived(
    kind === 'input'
      ? detectEvent(
          draft,
          shapes.events.map((candidate) => candidate.name),
          event?.name ?? selected,
        )
      : null,
  );

  const matches = (name: string): boolean => {
    const query = filter.trim().toLowerCase();
    if (query === '') return true;

    return (
      name.toLowerCase().includes(query) ||
      (factsFor[tool][name]?.fires.toLowerCase().includes(query) ?? false)
    );
  };

  const listedGroups = $derived(
    groups
      .map((group) => ({
        ...group,
        events: Object.entries(factsFor[tool])
          .filter(([name, entry]) => entry.group === group.id && matches(name))
          .map(([name]) => name),
      }))
      .filter((group) => group.events.length > 0),
  );

  const listedCount = $derived(
    listedGroups.reduce((total, group) => total + group.events.length, 0),
  );

  onMount(() => {
    interactive = true;
    import('./check')
      .then((module) => {
        checker = module;
      })
      .catch(() => {
        checkerFailed = true;
      });
  });

  const showDraft = (): void => {
    draft = drafts.get(tool, selected, kind);
    result = null;
    exampleError = false;
    startMessage = null;
  };

  const resetDraft = (): void => {
    draft = drafts.reset(tool, selected, kind);
    result = null;
    startMessage = startingPointMessage('sample', 'payload');
  };

  const compactLayout = (): boolean =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 63.99rem)').matches;

  const selectEvent = async (name: string): Promise<void> => {
    selected = name;
    status = '';
    showDraft();
    if (!compactLayout()) return;

    await tick();
    const heading = document.getElementById('event-heading');
    heading?.focus();
    heading?.scrollIntoView({ block: 'start' });
  };

  const changeTool = (next: Tool): void => {
    const previous = selected;
    tool = next;
    status = '';
    if (!eventIn(next, selected)) {
      selected = data.shapes[next].events.some((candidate) => candidate.name === defaultEvent)
        ? defaultEvent
        : (data.shapes[next].events[0]?.name ?? defaultEvent);
      status = `${toolLabels[next]} has no ${previous} event. Showing ${selected}.`;
    }
    showDraft();
  };

  const changeKind = (next: PayloadKind): void => {
    kind = next;
    showDraft();
  };

  const editDraft = (text: string): void => {
    drafts.edit(tool, selected, kind, text);
    result = null;
    exampleError = false;
    startMessage = null;
  };

  const setDraft = (text: string): void => {
    draft = text;
    editDraft(text);
  };

  const useToolExample = (id: string): boolean => {
    const example = toolExamples.find((candidate) => candidate.id === id);
    if (!example) return false;

    const next = applyToolExample(draft, sampleFor(tool, selected, 'input'), example);
    if (next === null) {
      exampleError = true;
      return false;
    }

    setDraft(next);

    return true;
  };

  /** Moves a pasted payload to the event it says it is for, and keeps its text. */
  const useDetectedEvent = async (): Promise<boolean> => {
    const name = detectedEvent;
    if (!name) return false;

    const text = draft;
    drafts.move(tool, selected, name, kind, text);
    await selectEvent(name);
    setDraft(text);

    return true;
  };

  const check = async (): Promise<void> => {
    if (!event) return;
    checking = true;
    try {
      const module = checker ?? (await import('./check'));
      checker = module;
      result = module.checkPayload(tool, event.name, kind, cleanPayload(draft));
    } catch {
      checkerFailed = true;
    } finally {
      checking = false;
    }
  };

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('hook-explorer', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        shapes: data.shapes,
        state: () => ({
          tool,
          event: event?.name ?? selected,
          filter,
          kind,
          draft,
          status,
          checkerFailed,
          result,
          toolExampleIds: toolExamples.map((example) => example.id),
          detectedEvent,
          startMessage,
          listedEvents: listedGroups.flatMap((group) => group.events),
        }),
        setFilter: (query) => {
          filter = query;
        },
        selectEvent,
        changeTool,
        changeKind,
        setDraft,
        resetDraft,
        useToolExample,
        useDetectedEvent,
        check,
        settled: tick,
      });
    }),
  );

  const payloadKinds: readonly PayloadKind[] = ['input', 'output'];
  const tools: readonly Tool[] = ['claude', 'codex'];

  const kindLabels: Record<PayloadKind, { name: string; gloss: string }> = {
    input: { name: 'stdin', gloss: '(what it receives)' },
    output: { name: 'stdout', gloss: '(what it prints)' },
  };

  const stdoutExamples = $derived.by((): { label: string; value: object }[] => {
    if (kind !== 'output' || !event) return [];
    const hookEventName = event.name;
    if (hookEventName === 'PreToolUse') {
      return [
        {
          label: 'Deny the tool call',
          value: {
            hookSpecificOutput: {
              hookEventName,
              permissionDecision: 'deny',
              permissionDecisionReason: 'This action needs review.',
            },
          },
        },
        {
          label: 'Replace the shell command',
          value: {
            hookSpecificOutput: {
              hookEventName,
              permissionDecision: 'allow',
              updatedInput: { command: 'pwd' },
            },
          },
        },
      ];
    }
    if (hookEventName === 'PermissionRequest') {
      return [
        {
          label: 'Deny the request',
          value: {
            hookSpecificOutput: {
              hookEventName,
              decision: { behavior: 'deny', message: 'This action needs review.' },
            },
          },
        },
      ];
    }
    if (['SessionStart', 'UserPromptSubmit', 'SubagentStart'].includes(hookEventName)) {
      return [
        {
          label: 'Add context',
          value: {
            hookSpecificOutput: {
              hookEventName,
              additionalContext: 'Check the project conventions before editing.',
            },
          },
        },
      ];
    }
    if (['Stop', 'SubagentStop'].includes(hookEventName)) {
      return [
        {
          label: 'Continue with feedback',
          value: { decision: 'block', reason: 'Review the result before finishing.' },
        },
      ];
    }
    return [];
  });

  const names = (list: string[]): string => list.map((name) => `\`${name}\``).join(', ');
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

{#snippet onlyIn(label: string, input: string[], output: string[])}
  <li class="[overflow-wrap:anywhere]">
    <span class="font-semibold text-slate-800 dark:text-slate-100">Only in {label}:</span>
    {#if input.length === 0 && output.length === 0}
      nothing.
    {:else}
      {#if input.length > 0}<code>stdin</code> <CodeText text={names(input)} />{/if}{input.length >
        0 && output.length > 0
        ? '; '
        : ''}{#if output.length > 0}<code>stdout</code> <CodeText text={names(output)} />{/if}.
    {/if}
  </li>
{/snippet}

<div class="space-y-6 sm:space-y-10">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Hook Explorer
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      Pick a Claude Code or Codex hook event to see what it receives on <code>stdin</code> and check
      what it can send on <code>stdout</code>.
    </p>
    <a href="#payload" class="text-primary-700 dark:text-primary-300 underline underline-offset-2">
      Jump to the payload editor
    </a>
  </header>

  <TargetToggle
    value={tool}
    onChange={changeTool}
    name="hook-tool"
    legend="Hooks in"
    disabled={!interactive}
  />

  <div class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
    <nav aria-labelledby="events-heading" class="min-w-0 space-y-3 lg:space-y-4">
      <div class="space-y-2">
        <h2
          id="events-heading"
          class="sr-only text-xl font-bold text-balance text-slate-900 lg:not-sr-only dark:text-white"
        >
          Events
        </h2>
        <label
          for="event-filter"
          class="block text-sm font-semibold text-slate-800 dark:text-slate-100"
        >
          Filter events
        </label>
        <input
          id="event-filter"
          type="search"
          bind:value={filter}
          disabled={!interactive}
          placeholder="Tool, Stop, compaction…"
          class="focus-visible:outline-primary-600 w-full rounded-md border border-slate-500 bg-white px-3 py-1.5 text-base text-slate-900 focus-visible:outline-2 disabled:opacity-60 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

      {#if listedCount === 0}
        <p class="text-base [overflow-wrap:anywhere] text-slate-600 dark:text-slate-300">
          No events match <code>{filter.trim()}</code>.
        </p>
      {/if}

      {#if listedCount > 0}
        <div class="space-y-1 lg:hidden">
          <label for="event-picker" class="block font-semibold text-slate-800 dark:text-slate-100"
            >Event</label
          >
          <select
            id="event-picker"
            value={selected}
            disabled={!interactive}
            onchange={(event) => selectEvent(event.currentTarget.value)}
            class="focus-visible:outline-primary-600 min-h-11 w-full rounded-md border border-slate-500 bg-white px-3 font-mono text-slate-900 focus-visible:outline-2 dark:bg-slate-800 dark:text-slate-100"
          >
            {#if !listedGroups.some((group) => group.events.includes(selected))}
              <option value={selected} disabled>Choose a matching event</option>
            {/if}
            {#each listedGroups as group (group.id)}
              <optgroup label={group.title}>
                {#each group.events as name (name)}
                  <option value={name}>{name}</option>
                {/each}
              </optgroup>
            {/each}
          </select>
        </div>
      {/if}

      <div data-testid="event-list" class="hidden space-y-4 lg:block">
        {#each listedGroups as group (group.id)}
          <div class="space-y-1.5">
            <p
              id="group-{group.id}"
              class="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
            >
              {group.title}
            </p>
            <ul aria-labelledby="group-{group.id}" class="flex flex-wrap gap-1.5 lg:flex-col">
              {#each group.events as name (name)}
                <li class="min-w-0">
                  <button
                    type="button"
                    aria-current={name === event?.name ? 'true' : undefined}
                    disabled={!interactive}
                    onclick={() => selectEvent(name)}
                    class="focus-visible:outline-primary-600 w-full cursor-pointer rounded-md px-2 py-1 text-left font-mono text-sm [overflow-wrap:anywhere] focus-visible:outline-2 disabled:cursor-default {name ===
                    event?.name
                      ? 'bg-primary-600 dark:bg-primary-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'}"
                  >
                    {name}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
    </nav>

    {#if event && fact}
      <section
        aria-labelledby="event-heading"
        data-testid="event-detail"
        class="min-w-0 space-y-5 lg:space-y-8"
      >
        <!-- With nothing to say it leaves the flow, so the heading below lines up with the list's. -->
        <p
          role="status"
          data-testid="event-status"
          class="text-base text-slate-600 empty:sr-only dark:text-slate-300"
        >
          {status}
        </p>
        <div class="space-y-3">
          <h2
            id="event-heading"
            tabindex="-1"
            class="font-mono text-2xl font-bold [overflow-wrap:anywhere] text-slate-900 dark:text-white"
          >
            {event.name}
          </h2>
        </div>

        <section aria-labelledby="check-heading" class="space-y-4">
          <div class="sr-only sm:not-sr-only sm:space-y-1">
            <h3
              id="check-heading"
              class="text-xl font-bold text-balance text-slate-900 dark:text-white"
            >
              Check a payload
            </h3>
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              Edit the sample or paste JSON from your own hook.
            </p>
          </div>

          <fieldset class="min-w-0 space-y-1.5">
            <legend class="text-sm font-semibold text-slate-800 dark:text-slate-100">Check</legend>
            <div class="grid max-w-full grid-cols-2 sm:inline-grid {toggleTrack}">
              {#each payloadKinds as option (option)}
                <label
                  class="relative flex flex-col items-center justify-center gap-x-1 sm:flex-row {toggleOption(
                    kind === option,
                  )}"
                >
                  <input
                    type="radio"
                    name="payload-kind"
                    value={option}
                    checked={kind === option}
                    disabled={!interactive}
                    onchange={() => changeKind(option)}
                    class="sr-only"
                  />
                  <code>{kindLabels[option].name}</code>
                  <span class="font-normal">{kindLabels[option].gloss}</span>
                </label>
              {/each}
            </div>
          </fieldset>

          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <label
                for="payload"
                class="block text-sm font-semibold text-slate-800 dark:text-slate-100"
              >
                Payload
              </label>
              <Button
                icon={ShieldCheck}
                disabled={!interactive || checking}
                loading={checking}
                onclick={check}
              >
                Check it
              </Button>
            </div>
            <textarea
              id="payload"
              bind:value={draft}
              oninput={(event) => {
                // Read the element, not `draft`: the binding may not have updated yet.
                editDraft(event.currentTarget.value);
              }}
              rows={8}
              spellcheck="false"
              disabled={!interactive}
              class="focus-visible:outline-primary-600 block w-full rounded-md border border-slate-500 bg-white p-3 font-mono text-base text-slate-900 focus-visible:outline-2 disabled:opacity-60 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-100"
            ></textarea>
          </div>

          {#if detectedEvent}
            <p
              data-testid="detected-event"
              class="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-slate-700 dark:text-slate-200"
            >
              <span>
                This payload says it is for <code>{detectedEvent}</code>, not
                <code>{event.name}</code>.
              </span>
              <button
                type="button"
                disabled={!interactive}
                onclick={useDetectedEvent}
                class="text-primary-700 dark:text-primary-300 focus-visible:outline-primary-600 cursor-pointer font-semibold underline underline-offset-2 focus-visible:outline-2 disabled:cursor-default"
              >
                Switch to <code>{detectedEvent}</code>
              </button>
            </p>
          {/if}

          {#if toolExamples.length > 0}
            <div role="group" aria-label="Example tool call" class="space-y-1.5">
              <p class="text-base font-semibold text-slate-800 dark:text-slate-100">
                Fill in a tool call
              </p>
              <div class="flex flex-wrap gap-2">
                {#each toolExamples as example (example.id)}
                  <Button
                    variant="secondary"
                    size="small"
                    disabled={!interactive}
                    onclick={() => useToolExample(example.id)}
                  >
                    {#if example.label === example.toolName}
                      <code>{example.label}</code>
                    {:else}
                      {example.label}
                    {/if}
                  </Button>
                {/each}
              </div>
              {#if exampleError}
                <p role="alert" class="text-red-700 dark:text-red-300">
                  Fix the JSON first, then fill in a tool call.
                </p>
              {/if}
              <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
                Replaces <code>tool_name</code> and <code>tool_input</code> and leaves your other fields
                alone. The values are examples; a real call depends on the tool.
              </p>
            </div>
          {/if}

          {#if stdoutExamples.length > 0}
            <div role="group" aria-label="Example hook answers" class="flex flex-wrap gap-2">
              {#each stdoutExamples as example (example.label)}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={!interactive}
                  onclick={() => setDraft(JSON.stringify(example.value, null, 2))}
                  >{example.label}</Button
                >
              {/each}
            </div>
          {/if}

          <StartingPoint
            noun="payload"
            onSample={resetDraft}
            disabled={!interactive}
            message={startMessage}
          />

          <div data-testid="check-result">
            <VerdictPanel
              verdict={checkVerdict}
              label="Payload check"
              testId="check-verdict"
              busy={checking}
            >
              {#if result && !result.ok && !result.syntaxError}
                <ul class="space-y-1.5 text-sm text-red-800 dark:text-red-300">
                  {#each result.issues as issue, index (index)}
                    <li class="[overflow-wrap:anywhere]" data-testid="issue">
                      <span class="font-semibold">Error in</span>
                      {#if issue.path}
                        <code class="font-mono font-semibold" data-testid="issue-path"
                          >{issue.path}</code
                        >:
                      {:else}
                        <span class="font-semibold" data-testid="issue-path">the whole payload</span
                        >:
                      {/if}
                      {issue.message}
                    </li>
                  {/each}
                </ul>
              {/if}
            </VerdictPanel>
          </div>

          {#if checkerFailed}
            <p role="alert" class="text-base text-red-700 dark:text-red-400">
              The checker couldn’t load. Reload the page to try again.
            </p>
          {/if}
        </section>

        <div class="max-w-3xl space-y-4">
          <a
            class="text-primary-700 dark:text-primary-300 underline underline-offset-2"
            href={eventDocumentation(tool, event.name)}
            >Official <code>{event.name}</code> reference</a
          >
          <dl class="max-w-3xl space-y-2 text-slate-700 dark:text-slate-200">
            <div>
              <dt class="text-sm font-semibold text-slate-900 dark:text-white">When it fires</dt>
              <dd><CodeText text={`Fires ${fact.fires}`} /></dd>
            </div>
            <div>
              <dt class="text-sm font-semibold text-slate-900 dark:text-white">
                What its matcher matches
              </dt>
              <dd><CodeText text={fact.matcher ?? 'This event has no matcher.'} /></dd>
            </div>
            <div>
              <dt class="text-sm font-semibold text-slate-900 dark:text-white">
                Whether it can block
              </dt>
              <dd><CodeText text={fact.control} /></dd>
            </div>
          </dl>

          {#if inOther && comparison}
            <div class="max-w-3xl space-y-1.5 text-base text-slate-600 dark:text-slate-300">
              <p>
                {toolLabels[otherTool]} has a <code>{event.name}</code> event too.
                <button
                  type="button"
                  disabled={!interactive}
                  onclick={() => changeTool(otherTool)}
                  class="text-primary-700 dark:text-primary-300 focus-visible:outline-primary-600 cursor-pointer font-semibold underline underline-offset-2 focus-visible:outline-2 disabled:cursor-default"
                >
                  See the {toolLabels[otherTool]} version
                </button>
              </p>
              <ul data-testid="comparison" class="space-y-1">
                {@render onlyIn(
                  'Claude Code',
                  comparison.onlyClaude.input,
                  comparison.onlyClaude.output,
                )}
                {@render onlyIn('Codex', comparison.onlyCodex.input, comparison.onlyCodex.output)}
              </ul>
            </div>
          {:else}
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              Only {toolLabels[tool]} has this event.
            </p>
          {/if}
        </div>

        <section aria-labelledby="stdin-heading" class="space-y-4">
          <h3
            id="stdin-heading"
            class="text-xl font-bold text-balance text-slate-900 dark:text-white"
          >
            What it receives on <code>stdin</code>
          </h3>
          <FieldTree fields={event.input} {notes} testId="input-fields" />
          {#if shapes.commonInput.length > 0}
            <Disclosure
              summary="Fields every event gets ({shapes.commonInput.length})"
              testId="common-input"
            >
              <FieldTree fields={shapes.commonInput} {notes} />
            </Disclosure>
          {/if}
          <SampleBlock
            label="Sample `stdin`"
            text={event.sampleInput}
            disabled={!interactive}
            testId="sample-input"
          />
          {#if event.input.some((field) => field.name === 'tool_input')}
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              <CodeText
                text={'Strings in angle brackets are placeholders, and `tool_input` is `{}` here. A real one depends on the tool; “Fill in a tool call” under “Check a payload” adds one.'}
              />
            </p>
          {:else}
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              Strings in angle brackets are placeholders.
            </p>
          {/if}
        </section>

        <section aria-labelledby="stdout-heading" class="space-y-4">
          <h3
            id="stdout-heading"
            class="text-xl font-bold text-balance text-slate-900 dark:text-white"
          >
            What it can print on <code>stdout</code>
          </h3>
          {#if !ignoresCommandOutput(tool, event.name) && shapes.commonOutput.length > 0}
            <Disclosure
              summary="Fields every event can print ({shapes.commonOutput.length})"
              testId="common-output"
            >
              <FieldTree fields={shapes.commonOutput} />
            </Disclosure>
          {/if}
          {#if ignoresCommandOutput(tool, event.name)}
            <p>The harness ignores command <code>stdout</code> for decisions on this event.</p>
          {:else if event.outputAny}
            <p class="text-slate-700 dark:text-slate-200">
              The schema accepts any output for this event.
            </p>
          {:else if event.output.length > 0}
            <FieldTree fields={event.output} testId="output-fields" />
          {:else}
            <p class="text-slate-700 dark:text-slate-200">
              <CodeText text="This event has no `hookSpecificOutput`, only the fields above." />
            </p>
          {/if}
          {#if tool === 'claude' && event.output.length > 0}
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              <CodeText
                text={`\`hookSpecificOutput\` must include \`hookEventName\`, set to \`${event.name}\`.`}
              />
            </p>
          {/if}
          {#if !ignoresCommandOutput(tool, event.name) && event.outputStrict}
            <p class="max-w-3xl text-base text-slate-600 dark:text-slate-300">
              This checker rejects unknown keys. See the event’s reference for how Codex handles
              failed hooks.
            </p>
          {/if}
          <SampleBlock
            label="Sample `stdout`"
            text={event.sampleOutput}
            disabled={!interactive}
            testId="sample-output"
          />
        </section>
      </section>
    {/if}
  </div>

  <section aria-labelledby="exit-codes-heading" class="max-w-3xl space-y-4">
    <h2
      id="exit-codes-heading"
      class="text-xl font-bold text-balance text-slate-900 dark:text-white"
    >
      Exit codes
    </h2>
    <p
      class="max-w-3xl text-base text-slate-600 dark:text-slate-300"
      data-testid="verified-versions"
    >
      Checked against the Claude Code and Codex documentation on {documentationCheckedOn}.
    </p>
    <div class="grid gap-6 md:grid-cols-2">
      {#each tools as which (which)}
        <div class="space-y-2">
          <h3 class="font-semibold text-slate-900 dark:text-white">{toolLabels[which]}</h3>
          <ul class="list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
            {#each exitCodes[which] as line (line)}
              <li><CodeText text={line} /></li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </section>
</div>
