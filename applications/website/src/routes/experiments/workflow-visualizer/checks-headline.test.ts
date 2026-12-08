import { describe, expect, it } from 'vitest';

import { checksVerdict, summarizeChecks } from './checks-headline';
import type { WorkflowCheck } from './workflow-model';

const error = (line: number | null): WorkflowCheck => ({ severity: 'error', message: 'e', line });
const warning = (line: number | null): WorkflowCheck => ({
  severity: 'warning',
  message: 'w',
  line,
});

describe('summarizeChecks', () => {
  it('counts errors and warnings and words the headline', () => {
    expect(summarizeChecks([]).headline).toBe('Ready to run');
    expect(summarizeChecks([warning(1), warning(2)]).headline).toBe(
      'Ready to run, with 2 warnings',
    );
    expect(summarizeChecks([error(1), warning(2)])).toEqual({
      errors: 1,
      warnings: 1,
      headline: '1 error to fix',
    });
  });
});

describe('checksVerdict', () => {
  it('says what to do when the script is ready', () => {
    const verdict = checksVerdict([], false, true);

    expect(verdict.tone).toBe('good');
    expect(verdict.steps?.join(' ')).toContain('.claude/workflows/');
  });

  it('names the line of the first error to fix', () => {
    const verdict = checksVerdict([warning(2), error(7), error(9)], false, true);

    expect(verdict).toMatchObject({ headline: '2 errors to fix', tone: 'problem' });
    expect(verdict.steps?.[0]).toBe(
      'Start with the error on line 7, then fix the rest of the errors listed below.',
    );
  });

  it('points at the first warning, and copes with checks that have no line', () => {
    expect(checksVerdict([warning(null), warning(4)], false, true).steps?.[0]).toBe(
      'Read the warning on line 4 first, then the others listed below.',
    );
    expect(checksVerdict([warning(null), warning(null)], false, true).steps?.[0]).toBe(
      'Read the warnings listed below before you run it.',
    );
    expect(checksVerdict([error(null), error(null)], false, true).steps?.[0]).toBe(
      'Fix the errors listed below.',
    );
  });

  it('does not speak of the rest or the others when there is only one', () => {
    expect(checksVerdict([error(7)], false, true).steps?.[0]).toBe('Fix the error on line 7.');
    expect(checksVerdict([error(null)], false, true).steps?.[0]).toBe(
      'Fix the error listed below.',
    );
    expect(checksVerdict([error(7), warning(2)], false, true).steps?.[0]).toBe(
      'Fix the error on line 7, then read the warning.',
    );

    const oneWarning = checksVerdict([warning(4)], false, true);

    expect(oneWarning.steps?.[0]).toBe('Read the warning on line 4 before you run it.');
    expect(oneWarning.detail).toBe('Claude Code will run it, but this is worth a look first.');
    expect(checksVerdict([warning(null)], false, true).steps?.[0]).toBe(
      'Read the warning listed below before you run it.',
    );
  });

  it('holds back next steps while an edit is still being checked', () => {
    for (const checks of [[], [warning(1)], [error(1)]]) {
      for (const hasSteps of [true, false]) {
        const verdict = checksVerdict(checks, true, hasSteps);

        expect(verdict.detail).toBe('Checking your changes…');
        expect(verdict.steps).toEqual([]);
      }
    }
  });

  it('does not call a script with no steps ready to run', () => {
    const verdict = checksVerdict([], false, false);

    expect(verdict.headline).toBe('Nothing to run yet');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.steps).toEqual(['Add an agent() call to give it a first step.']);
  });

  it('still points at the warnings on a script with no steps', () => {
    const verdict = checksVerdict([warning(3)], false, false);

    expect(verdict).toMatchObject({ headline: 'Nothing to run yet', tone: 'caution' });
    expect(verdict.steps?.[1]).toContain('line 3');
  });

  it('puts errors first even when the script has no steps', () => {
    expect(checksVerdict([error(2)], false, false)).toMatchObject({
      headline: '1 error to fix',
      tone: 'problem',
    });
  });
});
