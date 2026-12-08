import { describe, expect, it } from 'vitest';

import { exitCodes, documentationCheckedOn } from './facts';

describe('exit code facts', () => {
  it('names the onFailure exception to non-blocking exit codes for Claude Code', () => {
    expect(exitCodes.claude.some((line) => line.includes('onFailure'))).toBe(true);
  });

  it('records when the public docs were checked', () => {
    expect(Number.isFinite(Date.parse(documentationCheckedOn))).toBe(true);
  });
});
