import { formatCompactTokenCount as formatTokens, parseTokenCount } from '$lib/experiments/format';

import { clampTo, ranges } from './scenario';

/** What a pasted `/context` readout says about the conversation. */
export type ContextReadout = {
  /** Tokens in the window now, which is the scenario's "Context now". */
  contextNow: number;
  /**
   * The system prompt, tools, memory files, skills, and agents that compacting keeps. Null when
   * the paste has none of those rows.
   */
  baseline: number | null;
  /** The sentence that says what was read. */
  summary: string;
  rows?: Row[];
  capacity?: number;
  reportedUsed?: number;
  residentRowTotal?: number;
};

export type ContextReadoutResult =
  { ok: true; readout: ContextReadout } | { ok: false; error: string };

export const NO_READOUT_MESSAGE =
  'That doesn’t look like what `/context` prints. Run `/context` in Claude Code and paste all of it, including the line with the total.';

/** Rows that make up the prefix every turn re-reads and compacting leaves alone. */
const PREFIX_LABELS = new Set([
  'system prompt',
  'system tools',
  'mcp tools',
  'memory files',
  'skills',
  'custom agents',
]);

/** Rows that are reported but are not tokens in the conversation. */
const NOT_IN_USE_LABELS = new Set(['free space', 'autocompact buffer', 'compact buffer']);

/** Every row label `/context` prints. A line shaped `name: 12` is only a readout row if it is one. */
const KNOWN_LABELS = new Set([...PREFIX_LABELS, ...NOT_IN_USE_LABELS, 'messages']);

const tidyLabel = (label: string): string =>
  label
    .toLowerCase()
    .replace(/\(\s*deferred\s*\)/g, ' ')
    .replace(/[*_`]/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim();

const readAmount = (text: string): number | null => {
  const cleaned = text.trim().replace(/^~/, '');

  return /^\d/.test(cleaned) ? parseTokenCount(cleaned) : null;
};

type Row = { label: string; tokens: number; deferred: boolean };

// `⛁ System prompt: 2.3k tokens (0.2%)`. The percentage and the word `tokens` are optional.
const labelledRow =
  /^(?<label>[^:|]+?)\s*:\s*~?(?<amount>\d[\d,]*(?:\.\d+)?\s*[kKmM]?)(?:\s*tokens?)?(?:\s*\(\s*\d+(?:\.\d+)?\s*%\s*\))?\s*$/;

const readRow = (raw: string): Row | null => {
  // A line under a category, such as `└ CLAUDE.md: 1.2k tokens`, breaks down a row already counted.
  if (/^\s*[└├│]/.test(raw)) return null;

  const stripped = raw.replace(/[*_`]/g, '').trim();
  let label: string;
  let amount: string;

  if (stripped.startsWith('|')) {
    const cells = stripped
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
    [label, amount] = [cells[0] ?? '', cells[1] ?? ''];
  } else {
    const match = labelledRow.exec(stripped.replace(/^[^\p{L}\p{N}]+/u, ''));
    if (!match?.groups) return null;
    [label, amount] = [match.groups.label, match.groups.amount];
  }

  const tokens = readAmount(amount);
  if (tokens === null || label === '') return null;

  return { label: tidyLabel(label), tokens, deferred: /\bdeferred\b/i.test(label) };
};

// The header's used/total pair, such as `190k/1000k tokens (19%)` or `35.5k / 1m (4%)`.
const headerPair =
  /(?<![\d./\w])(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)\s*\/\s*(\d[\d,]*(?:\.\d+)?\s*[kKmM]?)(?![\d/\w])/;

const readHeader = (lines: string[]): { used: number; capacity: number } | null => {
  for (const line of lines) {
    const match = headerPair.exec(line);
    if (!match) continue;

    const used = parseTokenCount(match[1]);
    const total = parseTokenCount(match[2]);
    if (used !== null && total !== null && total >= 1000 && used <= total)
      return { used, capacity: total };
  }

  return null;
};

/**
 * Reads what Claude Code's `/context` prints, in either form: the interactive view's
 * `label: 12k tokens (1%)` lines or print mode's Markdown table. The context is the header's used
 * total when there is one, and otherwise the rows that are in the window. Deferred rows aren't
 * in the window, so nothing counts them.
 */
export const parseContextReadout = (text: string): ContextReadoutResult => {
  const lines = text.split(/\r?\n/);
  const rows = lines.flatMap((line) => {
    const row = readRow(line);

    // Other `label: number` lines, and the per-tool or per-skill detail tables, are not categories.
    return row && KNOWN_LABELS.has(row.label) ? [row] : [];
  });
  const resident = rows.filter((row) => !row.deferred && !NOT_IN_USE_LABELS.has(row.label));
  const prefix = resident.filter((row) => PREFIX_LABELS.has(row.label));

  const fromRows = resident.reduce((sum, row) => sum + row.tokens, 0);
  const header = readHeader(lines);
  const used = header?.used ?? (resident.length > 0 ? fromRows : null);

  if (used === null || used <= 0) return { ok: false, error: NO_READOUT_MESSAGE };

  // The page keeps these inside the ranges its fields accept, so the summary says what it will show.
  const contextNow = clampTo(ranges.contextNow, used);
  const prefixTokens = prefix.reduce((sum, row) => sum + row.tokens, 0);
  const inconsistentPrefix = prefixTokens > used;
  const baseline =
    prefix.length > 0 && !inconsistentPrefix ? clampTo(ranges.baseline, prefixTokens) : null;

  return {
    ok: true,
    readout: {
      contextNow,
      baseline,
      ...(rows.length > 0 && { rows, residentRowTotal: fromRows }),
      ...(header && { capacity: header.capacity, reportedUsed: header.used }),
      summary:
        baseline === null
          ? `Read ${formatTokens(contextNow)} tokens in the window. ${
              inconsistentPrefix
                ? 'The baseline rows exceed the reported total.'
                : 'The paste had no resident system or tool rows.'
            } The baseline prefix is unchanged.`
          : `Read ${formatTokens(contextNow)} tokens in the window, ${formatTokens(baseline)} of them the system prompt, tools, and memory that compacting keeps.`,
    },
  };
};
