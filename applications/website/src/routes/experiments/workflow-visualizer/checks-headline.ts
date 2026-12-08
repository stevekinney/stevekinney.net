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
