#!/usr/bin/env bun
/**
 * Checks the deployed site: Markdown twins and llms.txt files (`agent-text`), search signals
 * (`search-signals`) and the Cloudflare zone's `Accept: text/markdown` rewrite (`zone-rewrite`).
 * Prints one PASS or FAIL line per check, then `failures=N`, and exits 1 when any check failed.
 * Run through `bun run live:check`; it reads the live site, so it is never a Turbo task.
 */
import path from 'node:path';
import { parseArgs } from 'node:util';
import { url as canonicalOrigin } from '@stevekinney/utilities/metadata';

import { runAgentTextChecks } from './agent-text-checks.ts';
import { createReporter, type LiveContext } from './live-site-support.ts';
import { runSearchSignalsChecks } from './search-signals-checks.ts';
import { runZoneRewriteChecks } from './zone-rewrite-checks.ts';

const suites = {
  'agent-text': runAgentTextChecks,
  'search-signals': runSearchSignalsChecks,
  'zone-rewrite': runZoneRewriteChecks,
} as const;

type SuiteName = keyof typeof suites;

const repositoryRoot = path.resolve(import.meta.dir, '../../..');

const usage = `Usage: bun run live:check [agent-text] [search-signals] [zone-rewrite]
  [--origin <url>] [--redirects <path>]`;

const main = async (): Promise<number> => {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: {
      origin: { type: 'string', default: 'https://stevekinney.com' },
      redirects: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const unknown = positionals.filter((name) => !(name in suites));
  if (unknown.length > 0) {
    console.error(`Unknown suite: ${unknown.join(', ')}\n${usage}`);
    return 2;
  }
  const selected = (positionals.length > 0 ? positionals : Object.keys(suites)) as SuiteName[];

  const report = createReporter();
  const context: LiveContext = {
    origin: (values.origin ?? '').replace(/\/+$/, ''),
    canonicalOrigin,
    redirectsPath: values.redirects
      ? path.resolve(values.redirects)
      : path.join(repositoryRoot, 'applications/website/static/_redirects'),
    report,
  };
  for (const name of selected) {
    try {
      await suites[name](context);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.fail(`${name} suite stopped: ${message}`);
    }
  }
  console.log(`failures=${report.failures()}`);
  return report.failures() > 0 ? 1 : 0;
};

process.exit(await main());
