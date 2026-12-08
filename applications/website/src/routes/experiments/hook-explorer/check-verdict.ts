import type { Verdict } from '$lib/experiments/verdict';

import type { CheckResult, PayloadKind } from './check';
import { toolLabels } from './facts';
import type { Tool } from './facts';

type Subject = { tool: Tool; event: string; kind: PayloadKind };

const kindName = (kind: PayloadKind): string => (kind === 'input' ? 'stdin' : 'stdout');

/** What the page says about the payload in the box, and what to do about it. */
export const buildCheckVerdict = (subject: Subject, result: CheckResult | null): Verdict => {
  const { tool, event, kind } = subject;
  const where = `${kindName(kind)} for ${event} in ${toolLabels[tool]}`;

  if (result === null) {
    return {
      headline: `Not checked yet: ${where}.`,
      detail: 'Nothing has been checked since the payload last changed.',
      steps: ['Press Check it to test the payload in the box.'],
    };
  }

  if (result.ok) {
    return {
      headline: `Valid ${where}.`,
      tone: 'good',
      detail: 'Every field matches the schema. The schema can’t tell what your hook does with it.',
      steps:
        kind === 'input'
          ? ['Pipe this into your hook script to see how it responds.']
          : ['Have your script print this and exit with 0, so the harness reads it.'],
    };
  }

  if (result.syntaxError) {
    return {
      headline: 'That isn’t valid JSON.',
      tone: 'problem',
      detail: result.syntaxError,
      steps: ['Fix the JSON first, then check it again.'],
    };
  }

  const [first] = result.issues;
  const count = result.issues.length;

  return {
    headline: count === 1 ? '1 problem to fix.' : `${count} problems to fix.`,
    tone: 'problem',
    steps: [
      ...(first ? [`Start with ${first.path || 'the whole payload'}: ${first.message}`] : []),
      'Edit the payload, then check it again.',
    ],
  };
};
