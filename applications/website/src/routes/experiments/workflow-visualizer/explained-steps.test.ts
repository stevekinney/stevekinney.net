import { describe, expect, it } from 'vitest';

import { analyzeWorkflow } from './analyze-workflow';
import { explainedSteps } from './explained-steps';
import type { Step } from './workflow-model';

const header = `export const meta = { name: 'audit', description: 'Audit each package' };\n`;

/** The line and kind of every step that shows its explanation. */
const explainedLines = (body: string): string[] => {
  const analysis = analyzeWorkflow(header + body);
  if (!analysis.ok) throw new Error(analysis.error.message);

  const explained = explainedSteps(analysis.steps);
  const found: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (typeof value === 'object' && value !== null) {
      if ('kind' in value && 'id' in value && explained.has(value.id as string)) {
        const step = value as Step;
        found.push(`${step.kind} on line ${step.line}`);
      }
      Object.values(value).forEach(visit);
    }
  };
  visit(analysis.steps);

  return found;
};

describe('explainedSteps', () => {
  it('explains the first of each kind of step and no later one', () => {
    expect(
      explainedLines(`await parallel(args.map((name) => () => agent(\`Read \${name}\`)));
await parallel(args.map((name) => () => agent(\`Check \${name}\`)));
await pipeline(args, (name) => agent(\`Fix \${name}\`));
await pipeline(args, (name) => agent(\`Test \${name}\`));
await workflow('one');
await workflow('two');
`),
    ).toEqual(['fan-out on line 2', 'pipeline on line 4', 'workflow on line 6']);
  });

  it('explains parallel() and Promise.all() apart, because they behave differently', () => {
    expect(
      explainedLines(`await Promise.all(args.map((name) => agent(\`Read \${name}\`)));
await parallel(args.map((name) => () => agent(\`Check \${name}\`)));
await Promise.all(args.map((name) => agent(\`Fix \${name}\`)));
`),
    ).toEqual(['fan-out on line 2', 'fan-out on line 3']);
  });

  it('counts steps nested in stages, branches, loops, try blocks, and helpers', () => {
    expect(
      explainedLines(`async function check(name) {
  await parallel(args.map((item) => () => agent(\`Check \${item}\`)));
}
for (const name of args) {
  try { await check(name); } catch (error) { await workflow('recover'); }
}
await check('again');
await parallel(args.map((item) => () => agent(\`Last \${item}\`)));
await workflow('finish');
`),
    ).toEqual(['fan-out on line 3', 'workflow on line 6']);
  });

  it('skips a branch with an else, which has nothing to explain', () => {
    expect(
      explainedLines(`if (args.a) { await agent('One'); } else { await agent('Two'); }
if (args.b) { await agent('Three'); }
if (args.c) { await agent('Four'); }
`),
    ).toEqual(['branch on line 3']);
  });
});
