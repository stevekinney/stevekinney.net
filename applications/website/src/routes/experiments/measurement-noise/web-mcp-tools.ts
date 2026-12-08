import { z } from 'zod';

import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { answerFor } from './answer';
import { describePaste, parseTimings, pasteFailed } from './parse-timings';
import {
  compare,
  describeComparison,
  emptyVerdictMessage,
  EXAMPLE,
  MAX_ROWS,
  parseMinutes,
  readGrid,
  reportRows,
} from './compare';
import type { Comparison } from './compare';

export type TaskRow = { a: string; b: string };

/** What the tools need from the page: its state, and the actions a visitor has. */
export type MeasurementNoisePage = {
  /** Whether the built-in example is read as five tasks each done both ways. */
  examplePaired: () => boolean;
  setExamplePaired: (paired: boolean) => void;
  /** The typed grid, one entry per row, exactly as typed. */
  rows: () => TaskRow[];
  /** Whether the typed grid treats each row as one task done both ways. */
  gridPaired: () => boolean;
  setGridPaired: (paired: boolean) => void;
  /** Types text into one cell of an existing row; `index` counts from zero. */
  setCell: (index: number, side: 'a' | 'b', text: string) => void;
  /** Adds an empty row, as the "Add a task" button does. */
  addRow: () => Promise<void>;
  /** Fills the grid with the sample and reads it as paired, as "Load the sample" does. */
  loadSample: () => void;
  /** Empties the grid, as "Start blank" does. */
  startBlank: () => void;
  /** Fills the grid from pasted text, as the paste box does, and returns what the page says about it. */
  pasteTimings: (text: string) => string;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const round = (value: number | null, decimals = 4): number | null =>
  value === null || !Number.isFinite(value)
    ? null
    : Math.round(value * 10 ** decimals) / 10 ** decimals;

/** The verdict as the page words it, with the numbers behind it. Null where the page shows none. */
const verdict = (comparison: Comparison | null): object | null => {
  if (!comparison) return null;

  const { test, paired } = comparison;
  const text = describeComparison(comparison);

  return {
    verdict: text.kind,
    // The page's own words: the answer, how much to worry about it, and what to do next.
    answer: describeVerdict(answerFor(comparison)),
    minutesBSaves: round(test.difference),
    interval95: { lower: round(test.lower), upper: round(test.upper) },
    tasksNeeded: comparison.tasks,
    tasksInData: paired ? comparison.a.length : { a: comparison.a.length, b: comparison.b.length },
    ...(paired
      ? { tasksQuickerUnderB: comparison.a.filter((value, i) => comparison.b[i] < value).length }
      : {}),
  };
};

const exampleAnswer = (page: MeasurementNoisePage): object => {
  const paired = page.examplePaired();

  return {
    design: paired ? 'five tasks, each done both ways' : 'ten different tasks',
    paired,
    minutesA: [...EXAMPLE.a],
    minutesB: [...EXAMPLE.b],
    ...verdict(compare(EXAMPLE.a, EXAMPLE.b, paired)),
  };
};

const yourAnswer = (page: MeasurementNoisePage): object => {
  const rows = page.rows();
  const paired = page.gridPaired();
  const report = reportRows(rows, paired);
  const { a, b } = readGrid(rows, paired);
  const comparison = compare(a, b, paired);

  return {
    rowsAreSameTaskBothWays: paired,
    rows: rows.map((row, index) => ({ task: index + 1, a: row.a, b: row.b })),
    rowLimit: MAX_ROWS,
    summary: report.summary,
    rowNotes: report.notes.flatMap((note) => (note ? [note] : [])),
    minutesA: a,
    minutesB: b,
    result: verdict(comparison),
    noVerdictBecause: comparison ? null : emptyVerdictMessage(paired),
  };
};

const answer = (page: MeasurementNoisePage): object => ({
  example: exampleAnswer(page),
  yours: yourAnswer(page),
});

/** The most minutes one cell takes through a tool; a larger number only overflows the statistics. */
const MAX_MINUTES = 1_000_000;

const cellText = z
  .union([z.string().max(40), z.number().min(0).max(MAX_MINUTES)])
  .optional()
  .describe(
    'Minutes for this task as a number from 0 to 1,000,000 such as 12 or 7.5. An empty string clears the cell. Leave it out to keep what is there.',
  );

export const createWebMcpTools = (page: MeasurementNoisePage): ExperimentTool[] => [
  defineTool({
    name: 'get_comparison',
    title: 'Read both verdicts',
    description:
      'Returns everything the page shows: the built-in example (ten timings read as ten different tasks or five paired tasks) with its verdict, 95% interval, and task-count advice, and the visitor’s typed grid with its rows, which rows are left out and why, and its own verdict. Cell text is returned as typed.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: () => answer(page),
  }),
  defineTool({
    name: 'set_example_design',
    title: 'Switch the example design',
    description:
      'Chooses how the built-in example (A: 40, 55, 30, 70, 45; B: 35, 46, 26, 60, 38 minutes) is read: as ten different tasks or as five tasks each done both ways. Returns both verdicts as the page now shows them.',
    input: z.object({
      paired: z
        .boolean()
        .describe(
          'true reads the numbers as five tasks each done under A and B; false reads them as ten different tasks.',
        ),
    }),
    untrustedContent: true,
    run: async ({ paired }) => {
      page.setExamplePaired(paired);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_grid_design',
    title: 'Switch the typed grid design',
    description:
      'Sets whether each row of the typed grid is the same task done both ways (paired) or a separate task (unpaired), as the checkbox does. Returns both verdicts as the page now shows them.',
    input: z.object({
      paired: z
        .boolean()
        .describe(
          'true: each row is one task timed under both A and B. false: the rows are unrelated tasks.',
        ),
    }),
    untrustedContent: true,
    run: async ({ paired }) => {
      page.setGridPaired(paired);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_task_times',
    title: 'Type task times',
    description:
      'Types minutes into the grid, one entry per task. A task past the last row adds rows first, up to 30. A or B left out keeps its cell; an empty string clears it. Nothing changes if any entry is invalid. Returns both verdicts as the page now shows them.',
    input: z.object({
      tasks: z
        .array(
          z.object({
            task: z
              .number()
              .int()
              .min(1)
              .max(MAX_ROWS)
              .describe(`The task’s row number, counting from 1, up to ${MAX_ROWS}.`),
            a: cellText.describe(
              'Minutes under A, the usual way of working. Non-negative number; an empty string clears the cell.',
            ),
            b: cellText.describe(
              'Minutes under B, the new way of working. Non-negative number; an empty string clears the cell.',
            ),
          }),
        )
        .min(1)
        .max(MAX_ROWS * 2)
        .describe('The cells to fill in. The same task may appear twice; the last entry wins.'),
    }),
    untrustedContent: true,
    run: async ({ tasks }) => {
      const entries = tasks.flatMap(({ task, a, b }) => [
        ...(a === undefined ? [] : [{ task, side: 'a' as const, text: String(a).trim() }]),
        ...(b === undefined ? [] : [{ task, side: 'b' as const, text: String(b).trim() }]),
      ]);

      for (const { task, side, text } of entries) {
        const minutes = parseMinutes(text);

        if (minutes === undefined || (minutes ?? 0) > MAX_MINUTES) {
          return {
            ok: false,
            error: `Task ${task}, ${side.toUpperCase()}: "${text}" is not a number of minutes. Use a number from 0 to ${MAX_MINUTES} like 12 or 7.5, or an empty string to clear the cell.`,
          };
        }
      }

      const needed = Math.max(0, ...entries.map(({ task }) => task));
      while (page.rows().length < needed) await page.addRow();

      for (const { task, side, text } of entries) page.setCell(task - 1, side, text);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'paste_timings',
    title: 'Paste timings into the grid',
    description:
      'Replaces the typed grid with pasted timings, as the paste box does. One task per line: A minutes then B minutes, separated by a tab, comma, semicolon or space. A header row, blank lines, Windows line endings, a leading task name and units like "40 min" are tolerated; a cell that is still not a number stays in the grid and is reported in rowNotes. Fails, changing nothing, when no timings can be read. Returns both verdicts as the page now shows them.',
    input: z.object({
      text: z
        .string()
        .min(1)
        .max(5000)
        .describe('The timings, for example "40\\t35\\n55\\t46". Up to 30 tasks are used.'),
    }),
    untrustedContent: true,
    run: async ({ text }) => {
      const pasted = parseTimings(text);
      if (pasteFailed(pasted)) return { ok: false, error: describePaste(pasted) };

      const said = page.pasteTimings(text);
      await page.settled();

      return { pasteResult: said, ...answer(page) };
    },
  }),
  defineTool({
    name: 'load_sample',
    title: 'Load the sample timings',
    description:
      'Fills the typed grid with the example timings (A: 40, 55, 30, 70, 45; B: 35, 46, 26, 60, 38) read as five tasks each done both ways, as "Load the sample" does. Returns both verdicts as the page now shows them.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      page.loadSample();
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'start_blank',
    title: 'Start with an empty grid',
    description:
      'Empties the typed grid back to five blank rows, as "Start blank" does. Returns both verdicts as the page now shows them.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      page.startBlank();
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'add_task',
    title: 'Add a task row',
    description:
      'Adds one empty row to the typed grid, as the "Add a task" button does. Fails at 30 rows. Returns both verdicts as the page now shows them.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (page.rows().length >= MAX_ROWS) {
        return {
          ok: false,
          error: `The grid is full at ${MAX_ROWS} tasks. Fill in or clear existing rows with set_task_times instead.`,
        };
      }

      await page.addRow();
      await page.settled();

      return answer(page);
    },
  }),
];
