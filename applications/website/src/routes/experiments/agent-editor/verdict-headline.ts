import { targetLabels } from './document';
import type { Target } from './document';

type Counted = { severity: 'error' | 'warning' };

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** The verdict's one-line answer, such as `Ready for Codex, with 1 warning`. */
export const verdictHeadline = (target: Target, issues: readonly Counted[]): string => {
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const warnings = issues.length - errors;

  return errors > 0
    ? `${plural(errors, 'error')} to fix`
    : warnings > 0
      ? `Ready for ${targetLabels[target]}, with ${plural(warnings, 'warning')}`
      : `Ready for ${targetLabels[target]}`;
};
