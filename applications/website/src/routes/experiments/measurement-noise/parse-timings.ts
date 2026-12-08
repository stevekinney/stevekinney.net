import { MAX_ROWS, parseMinutes } from './compare';

export type PastedRow = { a: string; b: string };

export type PastedTimings = {
  /** The rows to put in the grid, at most `MAX_ROWS`. Cells hold text, so a bad one shows its own note. */
  rows: PastedRow[];
  /** The first line was a header, such as "A (usual), B (new)", and was left out. */
  skippedHeader: boolean;
  /** Lines past the grid's limit that were left out. */
  droppedLines: number;
};

const NUMERIC_TOKEN = /^\d+(?:[.,]\d+)?$/;

/** Removes a unit that follows a number, so "40 min 35 min" reads as "40 35". */
const stripUnits = (line: string): string => line.replace(/(\d)\s*(?:minutes?|mins?|m)\b/gi, '$1');

/** A line without the separators an export leaves at its end, which are not a column. */
const withoutTrailingSeparators = (line: string): string => line.replace(/[\s;]+$/, '');

/**
 * The separator of a spreadsheet paste: a tab, else a semicolon, when some line has one between
 * two cells. In such a paste an empty cell is a real column, so its lines are read by position.
 */
const pasteDelimiter = (lines: string[]): string | null =>
  ['\t', ';'].find((delimiter) =>
    lines.some((line) => withoutTrailingSeparators(line).includes(delimiter)),
  ) ?? null;

/**
 * Splits one line into cells: tabs, then semicolons, then spaces when every token is a number (so
 * "12,5 13,5" keeps its decimal commas), then commas, then runs of spaces. Trailing separators
 * are dropped because an empty last cell is not a column; a leading empty cell is kept. A line
 * from a spreadsheet paste is read by `delimitedCells` instead, which keeps every empty cell.
 */
const splitLine = (rawLine: string): { cells: string[]; decimalComma: boolean } => {
  const line = withoutTrailingSeparators(stripUnits(rawLine));

  for (const separator of ['\t', ';']) {
    if (line.includes(separator)) {
      return { cells: line.split(separator), decimalComma: true };
    }
  }

  const tokens = line.trim().split(/\s+/);
  if (tokens.length > 1 && tokens.every((token) => NUMERIC_TOKEN.test(token))) {
    return { cells: tokens, decimalComma: true };
  }

  if (line.includes(',')) return { cells: line.split(','), decimalComma: false };

  return { cells: tokens, decimalComma: false };
};

/** A cell as the grid should hold it: a trailing unit and a decimal comma don't make a number unreadable. */
const cleanCell = (cell: string, decimalComma: boolean): string => {
  let text = cell.trim().replace(/\s*(?:minutes?|mins?|m)$/i, '');
  if (decimalComma && /^\d+,\d+$/.test(text)) text = text.replace(',', '.');

  return text;
};

const isNumber = (text: string): boolean => typeof parseMinutes(text) === 'number';

/** Every cell of a line in a spreadsheet paste, in place, so a blank B is not a missing column. */
const delimitedCells = (line: string, delimiter: string): string[] =>
  stripUnits(line)
    .split(delimiter)
    .map((cell) => cleanCell(cell, true));

/** How many columns a spreadsheet paste has: its widest line, not counting trailing empty cells. */
const columnCount = (rows: string[][]): number =>
  Math.max(
    0,
    ...rows.map((cells) =>
      cells.reduce((last, cell, index) => (cell === '' ? last : index + 1), 0),
    ),
  );

/**
 * Reads timings pasted from a spreadsheet or a terminal: one task per line, A then B, separated by
 * a tab, semicolon, comma or spaces. It tolerates Windows line endings, blank lines, a header row,
 * a leading task name (the last two columns win) and units like "40 min". A line with one value
 * fills A and leaves B blank, so unpaired data pastes too. A cell that still isn't a number stays
 * as typed, so the grid says which task and side it couldn't read.
 *
 * In a tab- or semicolon-separated paste the last two columns of the whole paste win, not of each
 * line: a spreadsheet row with a task name and an empty B ends in a separator, and reading that
 * line on its own would take the task name for A.
 */
export const parseTimings = (text: string): PastedTimings => {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== '');
  const rows: PastedRow[] = [];
  let skippedHeader = false;
  let droppedLines = 0;

  const delimiter = pasteDelimiter(lines);
  const byPosition = new Map<number, string[]>();
  if (delimiter !== null) {
    for (const [index, line] of lines.entries()) {
      if (line.includes(delimiter)) byPosition.set(index, delimitedCells(line, delimiter));
    }
  }
  const firstColumn = Math.max(0, columnCount([...byPosition.values()]) - 2);

  const readPair = (index: number, line: string): string[] => {
    const positioned = byPosition.get(index);
    if (positioned) return positioned.slice(firstColumn, firstColumn + 2);

    const { cells, decimalComma } = splitLine(line);
    const tail = cells.length > 2 ? cells.slice(-2) : cells;

    return tail.map((cell) => cleanCell(cell, decimalComma));
  };

  for (const [index, line] of lines.entries()) {
    const [a = '', b = ''] = readPair(index, line);

    if (index === 0 && lines.length > 1 && !isNumber(a) && !isNumber(b)) {
      skippedHeader = true;
      continue;
    }

    if (rows.length >= MAX_ROWS) {
      droppedLines += 1;
      continue;
    }

    rows.push({ a, b });
  }

  return { rows, skippedHeader, droppedLines };
};

const HOW_TO_PASTE = 'Paste one task per line, A then B, separated by a tab, comma or space.';

/** True when a paste held no number at all, so there is nothing to put in the grid. */
export const pasteFailed = (pasted: PastedTimings): boolean =>
  !pasted.rows.some((row) => isNumber(row.a) || isNumber(row.b));

/** A cell with text that is not a number of minutes. A blank cell is skipped, not wrong. */
const unreadable = (cell: string): boolean => parseMinutes(cell) === undefined;

/** What the page says after a paste, in one or two sentences. */
export const describePaste = (pasted: PastedTimings): string => {
  if (pasted.rows.length === 0) return `Couldn’t read any timings. ${HOW_TO_PASTE}`;

  if (pasteFailed(pasted)) {
    return `None of that reads as a number of minutes, so the grid was left as it was. ${HOW_TO_PASTE}`;
  }

  const count = pasted.rows.length;
  const tasks = `${count} ${count === 1 ? 'task' : 'tasks'}`;
  // "Filled 3 tasks" beside a row the page can't use would claim more than the paste gave.
  const unread = pasted.rows.filter((row) => unreadable(row.a) || unreadable(row.b)).length;
  const marked =
    unread === 0
      ? ''
      : count === 1
        ? ' One of its cells isn’t a number of minutes, marked in the grid.'
        : ` ${unread} of them ${unread === 1 ? 'has' : 'have'} a cell that isn’t a number of minutes, marked in the grid.`;
  const header = pasted.skippedHeader ? ' The header row was skipped.' : '';
  const dropped =
    pasted.droppedLines > 0
      ? ` ${pasted.droppedLines} ${pasted.droppedLines === 1 ? 'line was' : 'lines were'} left out because the grid holds ${MAX_ROWS}.`
      : '';

  return `Filled ${tasks} from your paste.${marked}${header}${dropped}`;
};
