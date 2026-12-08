import { differenceDecimals, formatNumber, intervalDecimals } from './display';
import { plannedTasks } from './planner';
import { pairedTest, variance, welchTest } from './statistics';
import type { DifferenceTest } from './statistics';

/**
 * Five tasks, each timed under A and under B, in minutes. Every task is
 * quicker under B, but the tasks themselves range from 26 to 70 minutes.
 */
export const EXAMPLE = {
  a: [40, 55, 30, 70, 45],
  b: [35, 46, 26, 60, 38],
} as const;

/** The most tasks the typed grid holds. */
export const MAX_ROWS = 30;

/** What the page says instead of a verdict while the typed numbers can't make one. */
export const emptyVerdictMessage = (paired: boolean): string =>
  paired
    ? 'Fill in both times for at least two tasks to get a verdict.'
    : 'Fill in at least two times on each side to get a verdict.';

export type VerdictKind = 'distinguishable' | 'cant-tell';

export type Comparison = {
  paired: boolean;
  a: readonly number[];
  b: readonly number[];
  /** A − B with its 95% t interval: positive when B is quicker. */
  test: DifferenceTest;
  kind: VerdictKind;
  /** Tasks it would take to see a difference this size; null when that can't be planned. */
  tasks: number | null;
};

/**
 * Compares A with B: a paired t interval on the per-task differences, or
 * Welch's interval on two separate groups. Null below two tasks a side, or two
 * pairs, because that says nothing about spread.
 */
export const compare = (
  a: readonly number[],
  b: readonly number[],
  paired: boolean,
): Comparison | null => {
  let test: DifferenceTest | null;
  let sigma: number;

  if (paired) {
    const result = pairedTest(a, b);
    test = result;
    sigma = result?.differenceDeviation ?? Number.NaN;
  } else {
    test = welchTest(a, b);
    sigma = Math.sqrt((variance(a) + variance(b)) / 2);
  }

  if (!test) return null;

  return {
    paired,
    a,
    b,
    test,
    // With no spread there is no interval to read: a zero-width one isn't evidence.
    kind: !test.degenerate && (test.lower > 0 || test.upper < 0) ? 'distinguishable' : 'cant-tell',
    tasks: plannedTasks(
      sigma,
      Math.abs(test.difference),
      paired,
      paired ? a.length : Math.max(a.length, b.length),
    ),
  };
};

export type VerdictText = {
  kind: VerdictKind;
  headline: string;
  body: string;
  /** How many tasks would settle a "can't tell", in one sentence. */
  plan: string | null;
};

/** The verdict in words. B is always the condition being described. */
export const describeComparison = ({ paired, test, kind, tasks }: Comparison): VerdictText => {
  if (test.degenerate) {
    const gap = formatNumber(Math.abs(test.difference), 1);

    return {
      kind,
      headline: 'Can’t tell.',
      body: `${paired ? `Every task differs by exactly ${gap} minutes` : `Every time on a side is the same, ${gap} minutes apart`}, so there’s no spread to measure uncertainty from. Try more tasks, or timings that aren’t rounded.`,
      plan: null,
    };
  }

  const decimals = intervalDecimals(test.lower, test.upper);
  const show = (value: number): string => formatNumber(Math.abs(value), decimals);

  if (kind === 'distinguishable') {
    const faster = test.lower > 0;
    const [low, high] = faster ? [test.lower, test.upper] : [-test.upper, -test.lower];

    return {
      kind,
      headline: 'Distinguishable.',
      body: `B is ${show(low)}–${show(high)} minutes ${faster ? 'faster' : 'slower'} per task than A. The 95% interval leaves out zero.`,
      plan: null,
    };
  }

  // The first end that isn't zero names B; the second doesn't repeat it.
  const end = (value: number, faster: boolean, named: boolean): string =>
    value === 0
      ? 'no difference at all'
      : `${named ? 'B being ' : ''}${show(value)} minutes ${faster ? 'faster' : 'slower'}`;

  const seen = formatNumber(Math.abs(test.difference), differenceDecimals(test.lower, test.upper));

  return {
    kind,
    headline: 'Can’t tell.',
    body: `The data is consistent with anything from ${end(test.lower, false, true)} to ${end(test.upper, true, test.lower === 0)} per task.`,
    plan:
      tasks === null
        ? null
        : `You’d need about ${tasks} tasks${paired ? ', each done both ways,' : ' per condition'} to reliably see a difference this size (${seen} minutes).`,
  };
};

/**
 * A typed cell as minutes: null when it's blank, undefined when it isn't a
 * number of minutes.
 */
export const parseMinutes = (text: string): number | null | undefined => {
  const trimmed = text.trim();
  if (trimmed === '') return null;

  const value = Number(trimmed);

  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

/**
 * The typed grid as two lists of minutes. Paired, a row counts only when both
 * of its cells hold a number, so the tasks still line up. Unpaired, every
 * number counts on its own side.
 */
export const readGrid = (
  rows: readonly { a: string; b: string }[],
  paired: boolean,
): { a: number[]; b: number[] } => {
  const a: number[] = [];
  const b: number[] = [];

  for (const row of rows) {
    const valueA = parseMinutes(row.a);
    const valueB = parseMinutes(row.b);
    const okA = typeof valueA === 'number';
    const okB = typeof valueB === 'number';

    if (paired) {
      if (okA && okB) {
        a.push(valueA);
        b.push(valueB);
      }
    } else {
      if (okA) a.push(valueA);
      if (okB) b.push(valueB);
    }
  }

  return { a, b };
};

export type RowReport = {
  /** One message per row that has something wrong, in row order; null when the row is fine or empty. */
  notes: (string | null)[];
  /** The rows with anything typed in them. */
  entered: number;
  /** The rows the verdict is built from; unpaired, a row counts when either side is usable. */
  used: number;
  /** One sentence on what the verdict is built from, or null when nothing is typed yet. */
  summary: string | null;
};

/**
 * What the verdict is made of, and why any typed row was left out: a cell that
 * isn't a number of minutes, or, paired, a row with only one side filled in.
 */
export const reportRows = (
  rows: readonly { a: string; b: string }[],
  paired: boolean,
): RowReport => {
  let entered = 0;
  let used = 0;
  let usedA = 0;
  let usedB = 0;

  const notes = rows.map((row, index): string | null => {
    const valueA = parseMinutes(row.a);
    const valueB = parseMinutes(row.b);
    const okA = typeof valueA === 'number';
    const okB = typeof valueB === 'number';
    if (valueA === null && valueB === null) return null;

    entered += 1;
    if (okA) usedA += 1;
    if (okB) usedB += 1;
    if (paired ? okA && okB : okA || okB) used += 1;

    const task = `Task ${index + 1}`;
    const bad = [valueA === undefined ? 'A' : null, valueB === undefined ? 'B' : null].filter(
      Boolean,
    );
    if (bad.length > 0) {
      // Paired, one unreadable time drops the whole task. Unpaired, the other side still counts.
      const leftOut = paired
        ? 'this task is left out'
        : bad.length > 1
          ? 'those times are left out'
          : 'that time is left out';

      return `${task}: ${bad.join(' and ')} ${bad.length > 1 ? 'need' : 'needs'} a number of minutes, like 12 or 7.5, so ${leftOut}.`;
    }
    if (paired && (!okA || !okB)) {
      return `${task}: missing ${okA ? 'B' : 'A'}, so this task is left out.`;
    }

    return null;
  });

  const summary =
    entered === 0
      ? null
      : paired
        ? `Using ${used} of ${entered} ${entered === 1 ? 'task' : 'tasks'}.`
        : `Using ${usedA} ${usedA === 1 ? 'time' : 'times'} for A and ${usedB} for B.`;

  return { notes, entered, used, summary };
};
