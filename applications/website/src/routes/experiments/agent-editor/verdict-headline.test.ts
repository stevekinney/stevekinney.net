import { describe, expect, it } from 'vitest';

import { agentVerdict, orderIssues, verdictHeadline } from './verdict-headline';

const error = { severity: 'error' as const };
const warning = { severity: 'warning' as const };

describe('verdictHeadline', () => {
  it('counts errors, then warnings', () => {
    expect(verdictHeadline('claude', [error, error])).toBe('2 errors to fix');
    expect(verdictHeadline('codex', [warning])).toBe('Ready for Codex, with 1 warning');
    expect(verdictHeadline('claude', [])).toBe('Ready for Claude Code');
  });
});

describe('orderIssues', () => {
  it('puts errors first and keeps the order within each kind', () => {
    const issues = [
      { severity: 'warning' as const, message: 'a' },
      { severity: 'error' as const, message: 'b' },
      { severity: 'warning' as const, message: 'c' },
      { severity: 'error' as const, message: 'd' },
    ];

    expect(orderIssues(issues).map((issue) => issue.message)).toEqual(['b', 'd', 'a', 'c']);
  });
});

describe('agentVerdict', () => {
  it('says to fix errors first', () => {
    const verdict = agentVerdict('claude', [error], { fileName: 'a.md' });

    expect(verdict.tone).toBe('problem');
    // One error has no top to start at.
    expect(verdict.steps?.[0]).toBe('Fix the error listed below.');
    expect(agentVerdict('claude', [error, error], { fileName: 'a.md' }).steps?.[0]).toBe(
      'Fix the errors listed below, starting at the top.',
    );
  });

  it('waits for something to check before calling a blank agent broken', () => {
    const verdict = agentVerdict('claude', [error, error], { fileName: 'agent.md', blank: true });

    expect(verdict.headline).toBe('Nothing to check yet');
    expect(verdict.tone).toBeUndefined();
    expect(verdict.steps).toEqual([
      'Load the sample, paste an agent file, or fill in a name and a description.',
    ]);
  });

  it('still reports text that does not parse on an otherwise blank agent', () => {
    const verdict = agentVerdict('claude', [error, error], {
      fileName: 'agent.md',
      blank: true,
      unparsed: 1,
    });

    expect(verdict.headline).toBe('1 error to fix');
    expect(verdict.tone).toBe('problem');
    expect(verdict.steps).toEqual(['Fix the text in the field marked below, or clear it.']);
  });

  it('tells a clean file where to be saved', () => {
    const verdict = agentVerdict('claude', [], { fileName: 'code-reviewer.md' });

    expect(verdict.tone).toBe('good');
    expect(verdict.headline).toBe('Ready for Claude Code');
    expect(verdict.steps?.[0]).toContain('code-reviewer.md');
  });

  it('asks for a read of the warnings', () => {
    const verdict = agentVerdict('codex', [warning, warning], { fileName: 'a.toml' });

    expect(verdict.tone).toBe('caution');
    expect(verdict.steps?.[0]).toBe('Read the warnings below.');
  });

  it('names the limits a Codex file drops, without changing the headline', () => {
    const verdict = agentVerdict('codex', [], {
      fileName: 'a.toml',
      notWritten: ['tools', 'effort', 'permissionMode'],
    });

    expect(verdict.headline).toBe('Ready for Codex');
    expect(verdict.tone).toBe('caution');
    expect(verdict.steps?.join(' ')).toContain('tools, permissionMode');
  });

  it('does not warn about limits when exporting for Claude Code', () => {
    const verdict = agentVerdict('claude', [], { fileName: 'a.md', notWritten: ['tools'] });

    expect(verdict.tone).toBe('good');
  });

  it('says it is catching up while an edit is unchecked', () => {
    expect(agentVerdict('claude', [], { fileName: 'a.md', checking: true }).detail).toBe(
      'Checking your changes…',
    );
  });
});
