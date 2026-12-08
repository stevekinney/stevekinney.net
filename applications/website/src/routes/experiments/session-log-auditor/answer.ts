/**
 * The page's plain answer: one sentence for who the failures belong to, and a short list of what
 * to fix first. It is built only from counts and the fixed explainer text, never from transcript
 * text, so a WebMCP tool can return exactly the words the page shows, for the reader's own files
 * as well as for the sample.
 */
import { formatTokenCount } from '$lib/experiments/format';
import type { Verdict } from '$lib/experiments/verdict';

import { causeLabel, verdictOf } from './analysis';
import type { Analysis } from './analysis';
import { floorExplainers } from './floor-explainers';
import { dayOf } from './timeline';

/** How many floor problems the answer names. */
export const FIX_FIRST_LIMIT = 3;

/** A floor share at or above this much of all failures is a problem to fix, not a note. */
const PROBLEM_SHARE = 0.5;

const plural = (count: number, noun: string): string =>
  `${formatTokenCount(count)} ${noun}${count === 1 ? '' : 's'}`;

export type FixFirst = {
  category: string;
  title: string;
  fix: string;
  sessions: number;
  occurrences: number;
  lastSeen: string | null;
};

/**
 * The floor categories that hit the most sessions, most first. Clusters in one category share a
 * fix, so they are one item, and a session that hit two of them counts once.
 */
export const fixFirst = (analysis: Analysis, limit = FIX_FIRST_LIMIT): FixFirst[] => {
  const groups = new Map<
    string,
    { sessionIds: Set<string>; occurrences: number; lastSeen: string | null }
  >();

  for (const cluster of analysis.clusters) {
    if (verdictOf(cluster.category) !== 'floor') continue;

    const group = groups.get(cluster.category) ?? {
      sessionIds: new Set<string>(),
      occurrences: 0,
      lastSeen: null,
    };
    for (const id of cluster.sessionIds) group.sessionIds.add(id);
    group.occurrences += cluster.occurrences;
    if (cluster.lastSeen && (!group.lastSeen || cluster.lastSeen > group.lastSeen)) {
      group.lastSeen = cluster.lastSeen;
    }
    groups.set(cluster.category, group);
  }

  return [...groups.entries()]
    .map(([category, group]): FixFirst => {
      const explainer = floorExplainers[category];

      return {
        category,
        title: explainer?.title ?? `Floor failures: ${causeLabel(category)}`,
        fix: explainer?.fix ?? 'Fix it once in the repository or the machine, not in each session.',
        sessions: group.sessionIds.size,
        occurrences: group.occurrences,
        lastSeen: dayOf(group.lastSeen),
      };
    })
    .sort(
      (first, second) =>
        second.sessions - first.sessions ||
        second.occurrences - first.occurrences ||
        first.category.localeCompare(second.category),
    )
    .slice(0, limit);
};

const ambiguousFailures = (analysis: Analysis): number =>
  analysis.clusters
    .filter((cluster) => cluster.category === 'floor or task (ask)')
    .reduce((sum, cluster) => sum + cluster.occurrences, 0);

const unmatchedDetail = (count: number): string =>
  count > 0 ? ` No rule matched ${plural(count, 'failed tool call')}.` : '';

/** The page's headline in words, shared with the WebMCP tools. */
export const headlineOf = (analysis: Analysis): string =>
  analysis.floorShare === null
    ? `No failed tool calls in ${plural(analysis.sessions, 'session')}.`
    : analysis.floorFailures === 0 && ambiguousFailures(analysis) + analysis.unmatchedFailures > 0
      ? 'No failed tool calls matched a known environment problem.'
      : analysis.floorFailures === 0
        ? `Rules matched ${plural(analysis.failures, 'failed tool call')} to the tool harness or the task.`
        : `${Math.round(analysis.floorShare * 100)}% of failed tool calls matched a known environment problem.`;

/**
 * The answer and the next steps for the loaded sessions. The sample's sessions are made up, so
 * its answer carries no tone: a red panel would tell a visitor their own machine is broken
 * before they have loaded anything.
 */
export const buildAnswer = (analysis: Analysis, sample = false): Verdict => {
  const answer = answerFor(analysis);

  if (!sample) return answer;

  const { headline, detail, steps } = answer;

  return { headline, ...(detail ? { detail } : {}), ...(steps ? { steps } : {}) };
};

const answerFor = (analysis: Analysis): Verdict => {
  const headline = headlineOf(analysis);

  if (analysis.floorShare === null) {
    return {
      headline,
      tone: 'good',
      detail: 'Nothing in these transcripts failed, so there is nothing to fix on the machine.',
    };
  }

  if (analysis.floorFailures === 0) {
    const ambiguous = ambiguousFailures(analysis);

    if (ambiguous + analysis.unmatchedFailures > 0) {
      return {
        headline,
        tone: 'caution',
        detail: [
          ambiguous
            ? `Rules could not place ${plural(ambiguous, 'failed tool call')} with certainty.`
            : '',
          unmatchedDetail(analysis.unmatchedFailures),
        ]
          .join('')
          .trim(),
        steps: ['Open a row below to read its examples and decide which it is.'],
      };
    }

    return {
      headline,
      tone: 'good',
      detail: 'The rules matched these failures to the tool harness or the task.',
      steps: ['Open a row below to read its examples and check that.'],
    };
  }

  return {
    headline,
    tone: analysis.floorShare >= PROBLEM_SHARE ? 'problem' : 'caution',
    detail: `${plural(analysis.floorFailures, 'failed tool call')} out of ${formatTokenCount(analysis.failures)}, in ${formatTokenCount(analysis.floorSessions)} of ${plural(analysis.sessions, 'session')}, matched an environment rule.${unmatchedDetail(analysis.unmatchedFailures)}`,
    steps: fixFirst(analysis).map(
      (item) =>
        `${item.title} (${plural(item.sessions, 'session')} hit). ${item.fix}${item.lastSeen ? ` Last seen on ${item.lastSeen}.` : ''}`,
    ),
  };
};
