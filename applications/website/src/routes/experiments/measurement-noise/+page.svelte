<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import { onMount, tick } from 'svelte';

  import SEO from '$lib/components/seo.svelte';
  import Button from '$lib/components/button';
  import PasteBox from '$lib/experiments/paste-box.svelte';
  import { connectWebMcpTools } from '$lib/experiments/web-mcp/connect';
  import StartingPoint from '$lib/experiments/starting-point.svelte';
  import { startingPointMessage } from '$lib/experiments/starting-point';
  import { url } from '$lib/metadata';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  import {
    compare,
    emptyVerdictMessage,
    EXAMPLE,
    MAX_ROWS,
    parseMinutes,
    readGrid,
    reportRows,
  } from './compare';
  import DotPlot from './dot-plot.svelte';
  import { experiment } from './experiment';
  import { bodyClasses, fieldClasses, headingClasses } from './field-styles';
  import { describePaste, parseTimings, pasteFailed } from './parse-timings';
  import PerceptionGap from './perception-gap.svelte';
  import Verdict from './verdict.svelte';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([
    { name: 'Experiments', url: `${url}/experiments` },
    { name: experiment.title, url: `${url}/experiments/measurement-noise` },
  ]);

  let paired = $state(false);
  const example = $derived(compare(EXAMPLE.a, EXAMPLE.b, paired)!);

  let rows = $state(Array.from({ length: 5 }, () => ({ a: '', b: '' })));
  let gridPaired = $state(true);
  const typed = $derived.by(() => {
    const { a, b } = readGrid(rows, gridPaired);

    return compare(a, b, gridPaired);
  });

  const report = $derived(reportRows(rows, gridPaired));

  let table: HTMLTableElement | undefined = $state();
  let mounted = $state(false);
  let message: string | null = $state(null);
  let pasteMessage: string | null = $state(null);
  let pasteError: string | null = $state(null);

  const blankRows = (): { a: string; b: string }[] =>
    Array.from({ length: 5 }, () => ({ a: '', b: '' }));

  /** Fills the grid with the example, read as five tasks each done both ways. */
  const loadSample = (): void => {
    rows = EXAMPLE.a.map((a, index) => ({ a: String(a), b: String(EXAMPLE.b[index]) }));
    gridPaired = true;
    message = startingPointMessage('sample', 'grid');
    pasteMessage = null;
    pasteError = null;
  };

  const startBlank = (): void => {
    rows = blankRows();
    message = startingPointMessage('blank', 'grid');
    pasteMessage = null;
    pasteError = null;
  };

  /** Replaces the grid with pasted timings and returns what the page said about them. */
  const pasteTimings = (text: string): string => {
    const pasted = parseTimings(text);
    const said = describePaste(pasted);
    const failed = pasteFailed(pasted);

    message = null;
    pasteMessage = failed ? null : said;
    pasteError = failed ? said : null;

    // A paste with no number in it leaves the grid alone, so it can't replace good rows with words.
    if (!failed) {
      rows = [...pasted.rows, ...blankRows()].slice(0, Math.max(5, pasted.rows.length));
    }

    return said;
  };

  /** The paste box empties once its timings are in the grid, and keeps text it couldn't read. */
  const fillFromPaste = (text: string): boolean => {
    pasteTimings(text);

    return !pasteFailed(parseTimings(text));
  };

  /** Adds a row and moves focus into it, so the keyboard doesn't have to tab back past it. */
  const addRow = async (): Promise<void> => {
    rows.push({ a: '', b: '' });
    await tick();
    table?.querySelector<HTMLInputElement>(`input[data-row="${rows.length - 1}"]`)?.focus();
  };

  const sides = ['a', 'b'] as const;

  onMount(() => {
    mounted = true;
  });

  // An agent in the browser gets the same actions a visitor has, as WebMCP tools.
  onMount(() =>
    connectWebMcpTools('measurement-noise', async () => {
      const { createWebMcpTools } = await import('./web-mcp-tools');

      return createWebMcpTools({
        examplePaired: () => paired,
        setExamplePaired: (next) => {
          paired = next;
        },
        rows: () => $state.snapshot(rows),
        gridPaired: () => gridPaired,
        setGridPaired: (next) => {
          gridPaired = next;
        },
        setCell: (index, side, text) => {
          rows[index][side] = text;
        },
        addRow,
        loadSample,
        startBlank,
        pasteTimings,
        settled: tick,
      });
    }),
  );

  const designs = [
    { paired: false, label: 'Ten different tasks' },
    { paired: true, label: 'Five tasks, each done both ways' },
  ];
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<div class="space-y-12">
  <header class="max-w-3xl space-y-3">
    <h1 class="text-3xl font-bold tracking-tight text-balance text-slate-900 dark:text-white">
      Is the difference real, or just noise?
    </h1>
    <p class="text-lg text-slate-600 dark:text-slate-300">
      You tried a new way of working and it felt faster. Whether five timings can prove it depends
      less on the timings than on how you collected them. Here are the same ten numbers, read two
      ways. A is your usual way of working and B is the new one.
    </p>
  </header>

  <section aria-labelledby="example-heading" class="space-y-5">
    <div class="max-w-3xl space-y-1">
      <h2 id="example-heading" class={headingClasses}>The same numbers, two designs</h2>
      <p class={bodyClasses}>
        A took 40, 55, 30, 70, and 45 minutes. B took 35, 46, 26, 60, and 38. If those are ten
        different tasks, the gap between a 26-minute task and a 70-minute one swamps the 7 minutes B
        saves. If they’re the same five tasks done both ways, each task is compared with itself, and
        that spread drops out.
      </p>
    </div>

    <div
      role="group"
      aria-label="How the tasks were run"
      class="flex max-w-xl gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
    >
      {#each designs as design (design.label)}
        <button
          type="button"
          aria-pressed={paired === design.paired}
          onclick={() => (paired = design.paired)}
          class="focus-visible:outline-primary-600 flex-1 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-slate-300 dark:text-slate-300 dark:hover:bg-slate-700 dark:aria-pressed:bg-slate-600 dark:aria-pressed:text-white dark:aria-pressed:ring-slate-500"
        >
          {design.label}
        </button>
      {/each}
    </div>

    <Verdict comparison={example} label="Answer for the example" />
    <DotPlot comparison={example} />
  </section>

  <section aria-labelledby="yours-heading" class="space-y-5">
    <div class="max-w-3xl space-y-1">
      <h2 id="yours-heading" class={headingClasses}>Try your own numbers</h2>
      <p class={bodyClasses}>Minutes per task, one row per task. Blank cells are skipped.</p>
    </div>

    <StartingPoint
      noun="grid"
      onSample={loadSample}
      onBlank={startBlank}
      disabled={!mounted}
      {message}
    />

    <div class="grid max-w-3xl gap-x-10 gap-y-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div class="space-y-3">
        <label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" bind:checked={gridPaired} class="accent-primary-600 mt-1" />
          <span>Each row is the same task, done both ways. Leave this off for different tasks.</span
          >
        </label>

        <table bind:this={table} class="w-full text-left text-sm">
          <caption class="sr-only">Minutes per task</caption>
          <thead>
            <tr
              class="border-b border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              <th scope="col" class="py-2 pr-2 font-semibold">Task</th>
              <th scope="col" class="px-2 py-2 font-semibold">A (usual) minutes</th>
              <th scope="col" class="px-2 py-2 font-semibold">B (new) minutes</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row, index (index)}
              <!-- A row with a note keeps its divider under the note, so the note reads as part of
                   the row above it and not as the start of the next one. -->
              <tr
                class={report.notes[index] ? '' : 'border-b border-slate-100 dark:border-slate-800'}
              >
                <th
                  scope="row"
                  class="py-1.5 pr-2 font-normal text-slate-600 tabular-nums dark:text-slate-300"
                >
                  {index + 1}
                </th>
                {#each sides as side (side)}
                  <td class="px-2 py-1.5">
                    <input
                      type="text"
                      inputmode="decimal"
                      aria-label="{side.toUpperCase()} minutes, task {index + 1}"
                      aria-invalid={parseMinutes(row[side]) === undefined || undefined}
                      aria-describedby={report.notes[index] ? `row-note-${index}` : undefined}
                      data-row={index}
                      bind:value={row[side]}
                      class="{fieldClasses} w-full py-1"
                    />
                  </td>
                {/each}
              </tr>
              {#if report.notes[index]}
                <tr class="border-b border-slate-100 dark:border-slate-800">
                  <td
                    id="row-note-{index}"
                    colspan="3"
                    class="pb-2 text-sm text-red-700 dark:text-red-400"
                  >
                    {report.notes[index]}
                  </td>
                </tr>
              {/if}
            {/each}
          </tbody>
        </table>
        <Button
          variant="secondary"
          size="small"
          icon={Plus}
          disabled={rows.length >= MAX_ROWS}
          onclick={addRow}
        >
          Add a task
        </Button>
      </div>

      <PasteBox
        label="Or paste timings"
        action="Fill the grid"
        rows={7}
        onSubmit={fillFromPaste}
        message={pasteMessage}
        error={pasteError}
        disabled={!mounted}
      >
        {#snippet help()}
          One task per line: A, then B, separated by a tab, comma or space. A header row, task names
          and units are fine.
        {/snippet}
      </PasteBox>
    </div>

    <p role="status" class={bodyClasses} data-testid="your-rows-summary">
      {report.summary ?? ''}
    </p>

    {#if typed}
      <Verdict comparison={typed} testId="your-verdict" label="Answer for your numbers" />
    {:else}
      <p class={bodyClasses} data-testid="your-verdict-empty">
        {emptyVerdictMessage(gridPaired)}
      </p>
    {/if}
  </section>

  <section aria-labelledby="perception-heading" class="space-y-3">
    <h2 id="perception-heading" class={headingClasses}>Feeling faster isn’t a measurement</h2>
    <PerceptionGap />
  </section>

  <section
    aria-labelledby="notes-heading"
    class="max-w-3xl space-y-3 border-t border-slate-200 pt-8 dark:border-slate-700"
  >
    <h2 id="notes-heading" class={headingClasses}>What to measure, and how this works</h2>
    <p class={bodyClasses}>
      Measure the time to an accepted result, not to a first draft. Count rework (how often someone
      has to touch it again), review minutes, cost per accepted result rather than per run, and the
      bugs that got past review. A way of working that’s 20% faster but doubles rework hasn’t saved
      you anything, so pick the one endpoint you care about before you start, and measure a baseline
      before you change anything.
    </p>
    <p class={bodyClasses}>
      Don’t measure lines of code, suggestion acceptance rates (they go up when you stop reading),
      raw token counts, or how many agents you have running. None of them is an outcome, so no
      amount of data about them can tell you whether the work got better. “We didn’t measure it” is
      a more honest answer than any of those.
    </p>
    <p class={bodyClasses}>
      The verdict is a 95% t interval for A − B. Unpaired, it’s Welch’s interval, which doesn’t
      assume the two groups vary the same amount. Paired, it’s a one-sample interval on each task’s
      own difference. If the interval leaves out zero, the data can tell A and B apart. The
      task-count sentence finds the smallest number of tasks at which that same t interval would
      leave out zero, for a two-sided test at α = 0.05 with 80% power. It takes the spread and the
      difference from your data, so it assumes the gap you saw is the real one.
    </p>
  </section>
</div>
