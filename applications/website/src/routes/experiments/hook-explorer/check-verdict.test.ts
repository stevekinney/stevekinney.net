import { describe, expect, it } from 'vitest';

import { buildCheckVerdict } from './check-verdict';

const subject = { tool: 'claude', event: 'Stop', kind: 'input' } as const;

describe('buildCheckVerdict', () => {
  it('invites a check before one has run', () => {
    const verdict = buildCheckVerdict(subject, null);

    expect(verdict.tone).toBeUndefined();
    expect(verdict.headline).toContain('Not checked yet');
    expect(verdict.detail).toBe('Nothing has been checked since the payload last changed.');
    expect(verdict.steps?.[0]).toContain('Check it');
    expect(JSON.stringify(verdict)).not.toContain('starts as the sample');
  });

  it('says a valid payload is valid and what to do next', () => {
    const verdict = buildCheckVerdict(subject, { ok: true });

    expect(verdict.headline).toBe('Valid stdin for Stop in Claude Code');
    expect(verdict.tone).toBe('good');
    expect(buildCheckVerdict({ ...subject, kind: 'output' }, { ok: true }).steps?.[0]).toContain(
      'exit with 0',
    );
  });

  it('reports a syntax error as a problem and keeps its message', () => {
    const verdict = buildCheckVerdict(subject, {
      ok: false,
      syntaxError: 'Unexpected end',
      issues: [],
    });

    expect(verdict.headline).toBe('That isn’t valid JSON');
    expect(verdict.tone).toBe('problem');
    expect(verdict.detail).toBe('Unexpected end');
  });

  it('counts problems and points at the first one', () => {
    const verdict = buildCheckVerdict(subject, {
      ok: false,
      syntaxError: null,
      issues: [
        { path: 'session_id', message: 'Expected string' },
        { path: '', message: 'Bad' },
      ],
    });

    expect(verdict.headline).toBe('2 errors to fix');
    expect(verdict.steps?.[0]).toBe('Start with session_id, the first one listed.');
    expect(
      buildCheckVerdict(subject, {
        ok: false,
        syntaxError: null,
        issues: [{ path: '', message: 'Bad' }],
      }).headline,
    ).toBe('1 error to fix');
  });

  it('does not repeat a problem that is listed under the steps', () => {
    const one = buildCheckVerdict(subject, {
      ok: false,
      syntaxError: null,
      issues: [{ path: 'session_id', message: 'Expected string' }],
    });

    expect(one.steps).toEqual(['Fix session_id, then check it again.']);
    expect(one.steps?.join(' ')).not.toContain('Expected string');
  });
});
