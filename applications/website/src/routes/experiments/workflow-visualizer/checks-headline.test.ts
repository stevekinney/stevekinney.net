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
    const verdict = checksVerdict([], false);

    expect(verdict.tone).toBe('good');
    expect(verdict.steps?.join(' ')).toContain('.claude/workflows/');
  });

  it('names the line of the first error to fix', () => {
    const verdict = checksVerdict([warning(2), error(7), error(9)], false);

    expect(verdict).toMatchObject({ headline: '2 errors to fix', tone: 'problem' });
    expect(verdict.steps?.[0]).toBe(
      'Start with the error on line 7, then fix the rest of the errors listed below.',
    );
  });

  it('points at the first warning, and copes with checks that have no line', () => {
    expect(checksVerdict([warning(null), warning(4)], false).steps?.[0]).toContain('line 4');
    expect(checksVerdict([warning(null)], false).steps?.[0]).toContain('warnings listed below');
    expect(checksVerdict([error(null)], false).steps?.[0]).toBe(
      'Fix the errors listed below, then read the warnings.',
    );
  });

  it('holds back next steps while an edit is still being checked', () => {
    for (const checks of [[], [warning(1)], [error(1)]]) {
      const verdict = checksVerdict(checks, true);

      expect(verdict.detail).toBe('Checking your changes…');
      expect(verdict.steps).toEqual([]);
    }
  });
});
