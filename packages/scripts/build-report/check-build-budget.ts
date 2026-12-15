#!/usr/bin/env bun
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { BuildReport, SizedFileReport } from './types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = path.resolve(__dirname, '..', '..', '..');
const REPORT_PATH = path.resolve(
  REPOSITORY_ROOT,
  'tmp',
  'build-report',
  'website-build-report.json',
);

// Thresholds sit well above current actuals so routine changes don't trip them. The client chunk
// limit, for one, is ~67% over its ~30 kB actual.
// Current actuals: largestClientChunk ~30 kB, largestLazyClientChunk ~600 kB, mainStylesheet ~176 kB.
export const LARGEST_CLIENT_CHUNK_LIMIT = 50_000; // 50 kB uncompressed
// A chunk loaded only through `import()`, such as the Markdown editor and validators the skill
// and agent editor experiments load after the page renders. No page pays for it up front.
export const LARGEST_LAZY_CLIENT_CHUNK_LIMIT = 850_000; // 850 kB uncompressed
export const MAIN_STYLESHEET_LIMIT = 250_000; // 250 kB uncompressed

export type BudgetEvaluation = {
  violations: string[];
  summary: string;
};

type BudgetedAsset = {
  label: string;
  limit: number;
  asset: SizedFileReport | null | undefined;
};

/**
 * Checks a build report against the budget. An asset the report could not measure (null) is a
 * violation: a build that lost its client chunk or stylesheet must not pass as "0 bytes".
 */
export const evaluateBudget = (report: BuildReport): BudgetEvaluation => {
  const budgeted: BudgetedAsset[] = [
    {
      label: 'Largest client JS chunk',
      limit: LARGEST_CLIENT_CHUNK_LIMIT,
      asset: report.assets.largestClientChunk,
    },
    {
      label: 'Largest on-demand client JS chunk',
      limit: LARGEST_LAZY_CLIENT_CHUNK_LIMIT,
      asset: report.assets.largestLazyClientChunk,
    },
    { label: 'Main stylesheet', limit: MAIN_STYLESHEET_LIMIT, asset: report.assets.mainStylesheet },
  ];

  const violations: string[] = [];
  const measurements: string[] = [];

  for (const { label, limit, asset } of budgeted) {
    if (!asset) {
      violations.push(
        `${label}: not measured in the build report, so the budget cannot be checked`,
      );
      continue;
    }

    measurements.push(`${label} ${asset.bytes} bytes (<= ${limit})`);
    if (asset.bytes > limit) {
      violations.push(
        `${label}: ${asset.bytes} bytes exceeds limit of ${limit} bytes (${asset.path})`,
      );
    }
  }

  return {
    violations,
    summary: `Build budget check passed: ${measurements.join(', ')}.`,
  };
};

const run = async (): Promise<void> => {
  let report: BuildReport;
  try {
    const raw = await readFile(REPORT_PATH, 'utf8');
    report = JSON.parse(raw) as BuildReport;
  } catch {
    console.error(`Build report not found at ${REPORT_PATH}`);
    console.error('Run `bun run build:report` after a production build.');
    process.exit(1);
  }

  const { violations, summary } = evaluateBudget(report);

  if (violations.length > 0) {
    console.error('Build budget exceeded:');
    for (const violation of violations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(summary);
};

if (import.meta.main) {
  await run();
}
