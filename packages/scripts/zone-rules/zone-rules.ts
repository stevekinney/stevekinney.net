import { isDeepStrictEqual } from 'node:util';

import zoneRulesFile from './zone-rules.json';

/** The fields of a rule that decide what it does. Cloudflare assigns the rest (id, ref, version). */
export type ZoneRule = {
  description: string;
  expression: string;
  action: string;
  action_parameters: unknown;
  enabled: boolean;
};

export type ZoneRules = {
  zone: string;
  zoneId: string;
  /** Each phase's entrypoint rules, in the order Cloudflare runs them. */
  phases: Record<string, ZoneRule[]>;
};

/** A ruleset as Cloudflare's API returns it, reduced to the fields this module reads. */
export type LiveRuleset = {
  kind: string;
  phase: string;
  rules?: Array<Record<string, unknown>>;
};

export const zoneRules: ZoneRules = zoneRulesFile;

export const MARKDOWN_REWRITE_PHASE = 'http_request_transform';
export const MARKDOWN_REWRITE_DESCRIPTION = 'Markdown for agents: every other page';

const ruleFields = ['description', 'expression', 'action', 'action_parameters', 'enabled'] as const;

const pick = (rule: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(ruleFields.map((field) => [field, rule[field]]));

/**
 * Compares one phase's live rules with the expected ones, rule by rule and in order, and returns
 * a sentence for each difference.
 */
export const comparePhase = (
  phase: string,
  expected: readonly ZoneRule[],
  live: ReadonlyArray<Record<string, unknown>>,
): string[] => {
  const problems: string[] = [];
  if (live.length !== expected.length)
    problems.push(
      `${phase} has ${live.length} rules in the zone and ${expected.length} in the file`,
    );
  const count = Math.min(live.length, expected.length);
  for (let index = 0; index < count; index += 1) {
    const want = pick(expected[index] as unknown as Record<string, unknown>);
    const have = pick(live[index] ?? {});
    for (const field of ruleFields) {
      if (!isDeepStrictEqual(have[field], want[field]))
        problems.push(
          `${phase} rule ${index + 1} ("${String(want.description)}") ${field} differs: the zone has ` +
            `${JSON.stringify(have[field])}, the file has ${JSON.stringify(want[field])}`,
        );
    }
  }
  return problems;
};

/** The phases of the zone's own rulesets, as opposed to the ones Cloudflare manages. */
export const zonePhases = (rulesets: readonly LiveRuleset[]): string[] =>
  rulesets.filter((ruleset) => ruleset.kind === 'zone').map((ruleset) => ruleset.phase);

const markdownRewriteExpression = (rules: ZoneRules): string => {
  const rule = rules.phases[MARKDOWN_REWRITE_PHASE]?.find(
    (candidate) => candidate.description === MARKDOWN_REWRITE_DESCRIPTION,
  );
  if (!rule) throw new Error(`zone-rules.json has no "${MARKDOWN_REWRITE_DESCRIPTION}" rule`);
  return rule.expression;
};

/** The exact paths the Markdown rewrite leaves alone, other than the home page it handles apart. */
export const markdownRewriteSkippedPaths = (rules: ZoneRules = zoneRules): string[] =>
  [...markdownRewriteExpression(rules).matchAll(/http\.request\.uri\.path ne "([^"]+)"/gu)]
    .map((match) => match[1] ?? '')
    .filter((skipped) => skipped !== '/');

/** The path prefixes the Markdown rewrite leaves alone. */
export const markdownRewriteSkippedPrefixes = (rules: ZoneRules = zoneRules): string[] =>
  [
    ...markdownRewriteExpression(rules).matchAll(
      /not starts_with\(http\.request\.uri\.path, "([^"]+)"\)/gu,
    ),
  ].map((match) => match[1] ?? '');
