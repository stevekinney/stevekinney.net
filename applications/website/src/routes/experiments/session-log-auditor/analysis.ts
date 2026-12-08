/**
 * One pure function from the loaded records to everything the page shows:
 * the clusters, how many failures come from the floor, and failures per day.
 */
import type { AuditData } from './audit-data';
import { clusterErrors } from './clusters';
import type { Cluster } from './clusters';
import { categoriesOf, defaultRules, isFloorCategory, UNCLASSIFIED } from './rules';
import type { Rule } from './rules';
import { failuresByDay } from './timeline';
import type { DayBucket } from './timeline';

/** Who a failure belongs to, in one word, for the badge beside each cluster. */
export type Verdict = 'floor' | 'floor or task' | 'harness' | 'task' | 'unclassified';

/**
 * The floor is your environment; the harness is the tool call itself; the task
 * covers matched failures such as shell syntax errors.
 */
export const verdictOf = (category: string): Verdict => {
  if (isFloorCategory(category)) return 'floor';
  if (category === 'floor or task (ask)') return 'floor or task';
  if (category === 'harness' || category === 'hook block') return 'harness';
  if (category === UNCLASSIFIED) return 'unclassified';

  return 'task';
};

/**
 * The second line of a cluster's cause cell, in plain words: the part of the
 * category the badge doesn't already say. Never repeats the verdict.
 */
export const causeLabel = (category: string): string => {
  if (isFloorCategory(category)) return category.trim().replace(/^floor:\s*/i, '');
  if (category === 'floor or task (ask)') return 'check the examples';
  if (category === 'harness') return 'refused before it ran';
  if (category === 'hook block') return 'blocked by a tool hook';
  if (category === 'shell syntax') return 'shell could not parse the command';
  if (category === UNCLASSIFIED) return 'no rule matched';

  return category;
};

export type Analysis = {
  sessions: number;
  failures: number;
  floorFailures: number;
  unmatchedFailures: number;
  /** Floor failures over failures, or `null` with no failures. */
  floorShare: number | null;
  /** Sessions with at least one floor failure. */
  floorSessions: number;
  clusters: Cluster[];
  categories: string[];
  timeline: DayBucket[];
};

export const analyze = (data: AuditData, rules: readonly Rule[] = defaultRules): Analysis => {
  const clusters = clusterErrors(data.errors, rules);
  const floor = clusters.filter((cluster) => verdictOf(cluster.category) === 'floor');
  const failures = clusters.reduce((sum, cluster) => sum + cluster.occurrences, 0);
  const floorFailures = floor.reduce((sum, cluster) => sum + cluster.occurrences, 0);

  return {
    sessions: data.sessions.length,
    failures,
    floorFailures,
    unmatchedFailures: clusters
      .filter((cluster) => cluster.category === UNCLASSIFIED)
      .reduce((sum, cluster) => sum + cluster.occurrences, 0),
    floorShare: failures > 0 ? floorFailures / failures : null,
    floorSessions: new Set(floor.flatMap((cluster) => cluster.sessionIds)).size,
    clusters,
    categories: categoriesOf(rules),
    timeline: failuresByDay(clusters),
  };
};
