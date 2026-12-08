import type { Verdict } from '$lib/experiments/verdict';

import type { WorkflowCheck } from './workflow-model';

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** The counts and the headline the verdict panel shows for a list of checks. */
export const summarizeChecks = (
  checks: readonly WorkflowCheck[],
): { errors: number; warnings: number; headline: string } => {
  const errors = checks.filter((check) => check.severity === 'error').length;
  const warnings = checks.length - errors;
  const headline =
    errors > 0
      ? `${plural(errors, 'error')} to fix`
      : warnings > 0
        ? `Ready to run, with ${plural(warnings, 'warning')}`
        : 'Ready to run';

  return { errors, warnings, headline };
};

/** The first check of a severity that points at a line, so the next step can name where to start. */
const firstLine = (checks: readonly WorkflowCheck[], severity: WorkflowCheck['severity']) =>
  checks.find((check) => check.severity === severity && check.line !== null)?.line ?? null;

/**
 * The plain answer for a list of checks: whether Claude Code would run the script, and what to do
 * about it. `checking` is true while an edit hasn't been checked yet, when the old answer would mislead.
 */
export const checksVerdict = (checks: readonly WorkflowCheck[], checking: boolean): Verdict => {
  const { errors, warnings, headline } = summarizeChecks(checks);

  if (errors > 0) {
    const line = firstLine(checks, 'error');

    return {
      headline,
      tone: 'problem',
      detail: checking
        ? 'Checking your changes…'
        : 'Claude Code would refuse this script or stop partway through it.',
      steps: checking
        ? []
        : [
            line === null
              ? 'Fix the errors listed below, then read the warnings.'
              : `Start with the error on line ${line}, then fix the rest of the errors listed below.`,
            'The checks update as you edit.',
          ],
    };
  }

  if (warnings > 0) {
    const line = firstLine(checks, 'warning');

    return {
      headline,
      tone: 'caution',
      detail: checking
        ? 'Checking your changes…'
        : 'Claude Code will run it, but these are worth a look first.',
      steps: checking
        ? []
        : [
            line === null
              ? 'Read the warnings listed below before you run it.'
              : `Read the warning on line ${line} first, then the others listed below.`,
          ],
    };
  }

  return {
    headline,
    tone: 'good',
    // "Ready to run" already says there is nothing to fix, so the detail has nothing to add.
    ...(checking ? { detail: 'Checking your changes…' } : {}),
    steps: checking
      ? []
      : [
          'Save the script as a .js file in .claude/workflows/ to run it with Claude Code.',
          'Or turn it into a Codex workflow in the converter below.',
        ],
  };
};
