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

/**
 * Splits one line into cells: tabs, then semicolons, then spaces when every token is a number (so
 * "12,5 13,5" keeps its decimal commas), then commas, then runs of spaces. Trailing separators
 * are dropped because an empty last cell is not a column; a leading empty cell is kept.
 */
const splitLine = (rawLine: string): { cells: string[]; decimalComma: boolean } => {
  const line = stripUnits(rawLine).replace(/[\s;]+$/, '');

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

/**
 * Reads timings pasted from a spreadsheet or a terminal: one task per line, A then B, separated by
 * a tab, semicolon, comma or spaces. It tolerates Windows line endings, blank lines, a header row,
 * a leading task name (the last two columns win) and units like "40 min". A line with one value
 * fills A and leaves B blank, so unpaired data pastes too. A cell that still isn't a number stays
 * as typed, so the grid says which task and side it couldn't read.
 */
export const parseTimings = (text: string): PastedTimings => {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== '');
  const rows: PastedRow[] = [];
  let skippedHeader = false;
  let droppedLines = 0;

  for (const [index, line] of lines.entries()) {
    const { cells, decimalComma } = splitLine(line);
    const tail = cells.length > 2 ? cells.slice(-2) : cells;
    const [a = '', b = ''] = tail.map((cell) => cleanCell(cell, decimalComma));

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

/** What the page says after a paste, in one or two sentences. */
export const describePaste = (pasted: PastedTimings): string => {
  if (pasted.rows.length === 0) {
    return 'Couldn’t read any timings. Paste one task per line, A then B, separated by a tab, comma or space.';
  }

  const tasks = `${pasted.rows.length} ${pasted.rows.length === 1 ? 'task' : 'tasks'}`;
  const header = pasted.skippedHeader ? ' The header row was skipped.' : '';
  const dropped =
    pasted.droppedLines > 0
      ? ` ${pasted.droppedLines} ${pasted.droppedLines === 1 ? 'line was' : 'lines were'} left out because the grid holds ${MAX_ROWS}.`
      : '';

  return `Filled ${tasks} from your paste.${header}${dropped}`;
};
