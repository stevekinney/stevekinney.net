#!/usr/bin/env bun
/**
 * Checks the stevekinney.com zone's rules against zone-rules.json: every rule of every phase the
 * file lists, in order, and that the zone has no rules in a phase the file doesn't list. It reads
 * the zone with Cloudflare's `cf` command line (`cf auth login`, or `CLOUDFLARE_API_TOKEN`), and
 * changes nothing. Prints each difference and exits 1 when there is one.
 */
import { comparePhase, type LiveRuleset, zonePhases, zoneRules } from './zone-rules.ts';

const SETUP =
  "The zone check reads the rules with Cloudflare's `cf` command line. Install it with " +
  '`bun add --global cf` and sign in with `cf auth login`, or set CLOUDFLARE_API_TOKEN to a token ' +
  "that can read the zone's rulesets.";

const readZone = async (args: string[]): Promise<unknown> => {
  let child;
  try {
    child = Bun.spawn(['cf', ...args, '--zone', zoneRules.zoneId], {
      stdout: 'pipe',
      stderr: 'pipe',
    });
  } catch {
    throw new Error(`\`cf\` is not installed. ${SETUP}`);
  }
  const [output, errors, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0)
    throw new Error(`\`cf ${args.join(' ')}\` exited ${exitCode}:\n${errors.trim()}\n${SETUP}`);
  return JSON.parse(output) as unknown;
};

const main = async (): Promise<number> => {
  const rulesets = (await readZone(['rulesets', 'list'])) as LiveRuleset[];
  const live = new Set(zonePhases(rulesets));
  const problems: string[] = [];

  for (const [phase, expected] of Object.entries(zoneRules.phases)) {
    const ruleset = live.has(phase)
      ? ((await readZone(['rulesets', 'entrypoint', 'get', phase])) as LiveRuleset)
      : { kind: 'zone', phase, rules: [] };
    problems.push(...comparePhase(phase, expected, ruleset.rules ?? []));
  }

  for (const phase of live) {
    if (phase in zoneRules.phases) continue;
    const ruleset = (await readZone(['rulesets', 'entrypoint', 'get', phase])) as LiveRuleset;
    const count = ruleset.rules?.length ?? 0;
    if (count > 0)
      problems.push(`${phase} has ${count} rules in the zone and is missing from zone-rules.json`);
  }

  for (const problem of problems) console.log(`FAIL ${problem}`);
  const phases = Object.keys(zoneRules.phases).length;
  console.log(
    problems.length === 0
      ? `${zoneRules.zone} matches zone-rules.json (${phases} phases, no others with rules).`
      : `${problems.length} differences between ${zoneRules.zone} and zone-rules.json.`,
  );
  return problems.length === 0 ? 0 : 1;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  },
);
