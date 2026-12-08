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
  /** Nothing has been written yet, so there is nothing to call ready or broken. */
  blank?: boolean;
  /** How many structured fields hold text that does not parse, which a blank agent can still have. */
  unparsed?: number;
};

/** What the panel says about an agent with nothing in it, in the skill editor's words. */
export const BLANK_AGENT_HEADLINE = 'Nothing to check yet';

/**
 * The answer and the next step, in words: whether the file is ready, what to fix first, and where
 * to save it. The page and the `get_agent` WebMCP tool both show exactly this.
 */
export const agentVerdict = (
  target: Target,
  issues: readonly Counted[],
  { checking = false, notWritten = [], fileName, blank = false, unparsed = 0 }: VerdictContext,
): Verdict => {
  // A blank form fails every required field at once. Listing those in red before anything has
  // been typed reads as a broken page, so the panel waits for something to check.
  // Text the reader typed into a structured field is something to check, even on an empty form.
  if (blank && unparsed > 0) {
    return {
      headline: unparsed === 1 ? '1 error to fix' : `${unparsed} errors to fix`,
      tone: 'problem',
      detail:
        unparsed === 1
          ? 'One field holds text that doesn’t parse, so the export leaves it out.'
          : 'Some fields hold text that doesn’t parse, so the export leaves them out.',
      steps: [
        unparsed === 1
          ? 'Fix the text in the field marked below, or clear it.'
          : 'Fix the text in the fields marked below, or clear it.',
      ],
    };
  }

  if (blank) {
    return {
      headline: BLANK_AGENT_HEADLINE,
      detail: 'Add a name, a description, or a system prompt to see what needs fixing.',
      steps: ['Load the sample, paste an agent file, or fill in a name and a description.'],
    };
  }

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
        : unparsed > 0
          ? 'The export keeps the last version of any field that doesn’t parse.'
          : `${targetLabels[target]} may reject or skip this file. You can still export it.`,
      steps: [
        errors === 1
          ? 'Fix the error listed below.'
          : 'Fix the errors listed below, starting at the top.',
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
