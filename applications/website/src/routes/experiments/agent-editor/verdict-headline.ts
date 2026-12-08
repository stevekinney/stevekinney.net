import type { Verdict } from '$lib/experiments/verdict';

import { installFolders, targetLabels } from './document';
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

/** Errors first, so the list reads as "fix these first". The order within each kind is kept. */
export const orderIssues = <Issue extends Counted>(issues: readonly Issue[]): Issue[] => [
  ...issues.filter((issue) => issue.severity === 'error'),
  ...issues.filter((issue) => issue.severity !== 'error'),
];

/** Settings a Claude Code agent uses to limit what it can do, which a Codex agent file can't carry. */
export const restrictionKeys: readonly string[] = ['tools', 'disallowedTools', 'permissionMode'];

type VerdictContext = {
  /** True while an edit hasn't been checked yet. */
  checking?: boolean;
  /** The other tool's settings the export leaves out. */
  notWritten?: readonly string[];
  /** The file name the export would be saved as, such as `code-reviewer.md`. */
  fileName: string;
};

/**
 * The answer and the next step, in words: whether the file is ready, what to fix first, and where
 * to save it. The page and the `get_agent` WebMCP tool both show exactly this.
 */
export const agentVerdict = (
  target: Target,
  issues: readonly Counted[],
  { checking = false, notWritten = [], fileName }: VerdictContext,
): Verdict => {
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const warnings = issues.length - errors;
  const dropped =
    target === 'codex' ? notWritten.filter((key) => restrictionKeys.includes(key)) : [];
  const droppedStep =
    dropped.length > 0
      ? `The Claude Code file limits this agent with ${dropped.join(', ')}. A Codex agent file can’t carry that, so the limit doesn’t apply there.`
      : null;
  const saveAs = `${installFolders[target]}${fileName}`;
  const headline = verdictHeadline(target, issues);

  if (errors > 0) {
    return {
      headline,
      tone: 'problem',
      detail: checking
        ? 'Checking your changes…'
        : `${targetLabels[target]} may reject or skip this file. You can still export it.`,
      steps: [
        `Fix the ${errors === 1 ? 'error' : 'errors'} listed below, starting at the top.`,
        ...(droppedStep ? [droppedStep] : []),
      ],
    };
  }

  if (warnings > 0 || droppedStep) {
    return {
      headline,
      tone: 'caution',
      detail: checking
        ? 'Checking your changes…'
        : 'The file loads, but something in it may not be what you meant.',
      steps: [
        ...(warnings > 0 ? [`Read the ${warnings === 1 ? 'warning' : 'warnings'} below.`] : []),
        ...(droppedStep ? [droppedStep] : []),
        `Download it or copy it, then save it as ${saveAs}.`,
      ],
    };
  }

  return {
    headline,
    tone: 'good',
    // "Ready" already says there is nothing to fix, so the detail has nothing to add.
    ...(checking ? { detail: 'Checking your changes…' } : {}),
    steps: [`Download it or copy it, then save it as ${saveAs}.`],
  };
};
