import { describe, expect, test } from 'bun:test';

import {
  evaluateBudget,
  LARGEST_CLIENT_CHUNK_LIMIT,
  LARGEST_LAZY_CLIENT_CHUNK_LIMIT,
  MAIN_STYLESHEET_LIMIT,
} from './check-build-budget.ts';
import type { BuildReport, SizedFileReport } from './types.ts';

const asset = (bytes: number): SizedFileReport => ({
  path: 'build/asset',
  bytes,
  formattedSize: '',
  gzipBytes: 0,
  formattedGzipSize: '',
});

const reportWith = (assets: {
  largestClientChunk: SizedFileReport | null;
  largestLazyClientChunk: SizedFileReport | null;
  mainStylesheet: SizedFileReport | null;
}): BuildReport => ({ assets }) as unknown as BuildReport;

const withinLimits = {
  largestClientChunk: asset(LARGEST_CLIENT_CHUNK_LIMIT),
  largestLazyClientChunk: asset(LARGEST_LAZY_CLIENT_CHUNK_LIMIT),
  mainStylesheet: asset(MAIN_STYLESHEET_LIMIT),
};

describe('evaluateBudget', () => {
  test('passes when every asset is at or under its limit', () => {
    const { violations, summary } = evaluateBudget(reportWith(withinLimits));

    expect(violations).toEqual([]);
    expect(summary).toContain('passed');
  });

  test('fails when an asset was not measured', () => {
    for (const key of Object.keys(withinLimits) as (keyof typeof withinLimits)[]) {
      const { violations } = evaluateBudget(reportWith({ ...withinLimits, [key]: null }));

      expect(violations).toHaveLength(1);
      expect(violations[0]).toContain('not measured');
    }
  });

  test('fails when an asset is over its limit', () => {
    const { violations } = evaluateBudget(
      reportWith({ ...withinLimits, mainStylesheet: asset(MAIN_STYLESHEET_LIMIT + 1) }),
    );

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Main stylesheet');
    expect(violations[0]).toContain('exceeds');
  });
});
