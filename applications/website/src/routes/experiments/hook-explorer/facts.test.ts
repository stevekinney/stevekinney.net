import { describe, expect, it } from 'vitest';

import { exitCodes, verifiedVersions } from './facts';

describe('exit code facts', () => {
  it('names the onFailure exception to non-blocking exit codes for Claude Code', () => {
    expect(exitCodes.claude.some((line) => line.includes('onFailure'))).toBe(true);
  });

  it('records the versions the page shows', () => {
    expect(verifiedVersions.claude).toMatch(/^\d+\.\d+\.\d+$/);
    expect(verifiedVersions.codex).toMatch(/^\d+\.\d+$/);
  });
});
