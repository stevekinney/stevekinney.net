import { describe, expect, test } from 'bun:test';

import {
  comparePhase,
  MARKDOWN_REWRITE_DESCRIPTION,
  MARKDOWN_REWRITE_PHASE,
  markdownRewriteSkippedPaths,
  markdownRewriteSkippedPrefixes,
  zonePhases,
  zoneRules,
  type ZoneRule,
} from './zone-rules.ts';

const rule: ZoneRule = {
  description: 'www to apex',
  expression: '(http.host eq "www.example.com")',
  action: 'redirect',
  action_parameters: { from_value: { status_code: 308 } },
  enabled: true,
};

const live = (overrides: Partial<ZoneRule> = {}): Record<string, unknown> => ({
  id: 'assigned-by-cloudflare',
  ref: 'assigned-by-cloudflare',
  version: '3',
  last_updated: '2026-12-15T00:00:00Z',
  ...rule,
  ...overrides,
});

describe('comparePhase', () => {
  test('ignores the fields Cloudflare assigns', () => {
    expect(comparePhase('phase', [rule], [live()])).toEqual([]);
  });

  test('reports a changed expression, action parameter or switch', () => {
    const problems = comparePhase(
      'phase',
      [rule],
      [
        live({
          expression: '(http.host eq "www.example.org")',
          action_parameters: { from_value: { status_code: 301 } },
          enabled: false,
        }),
      ],
    );
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain('expression differs');
  });

  test('reports a missing or extra rule, and rules in a different order', () => {
    const other: ZoneRule = { ...rule, description: 'another rule' };
    expect(comparePhase('phase', [rule, other], [live()])).toEqual([
      'phase has 1 rules in the zone and 2 in the file',
    ]);
    expect(comparePhase('phase', [rule, other], [live(other), live()])).not.toEqual([]);
  });
});

test('zonePhases keeps the zone’s own rulesets, not the managed ones', () => {
  expect(
    zonePhases([
      { kind: 'managed', phase: 'ddos_l7' },
      { kind: 'zone', phase: 'http_request_transform' },
    ]),
  ).toEqual(['http_request_transform']);
});

test('the Markdown rewrite’s skipped paths and prefixes come from its expression', () => {
  const rules = {
    ...zoneRules,
    phases: {
      [MARKDOWN_REWRITE_PHASE]: [
        {
          ...rule,
          description: MARKDOWN_REWRITE_DESCRIPTION,
          expression:
            '(http.request.uri.path ne "/" and not starts_with(http.request.uri.path, "/a/") and ' +
            'not starts_with(http.request.uri.path, "/b/") and http.request.uri.path ne "/feed" and ' +
            'http.request.uri.path ne "/other-feed")',
        },
      ],
    },
  };
  expect(markdownRewriteSkippedPaths(rules)).toEqual(['/feed', '/other-feed']);
  expect(markdownRewriteSkippedPrefixes(rules)).toEqual(['/a/', '/b/']);
  expect(() => markdownRewriteSkippedPaths({ ...zoneRules, phases: {} })).toThrow();
});
