import { describe, expect, it } from 'vitest';

import { NO_READOUT_MESSAGE, parseContextReadout } from './context-readout';

const printMode = `## Context Usage

**Model:** claude-sonnet-5-5
**Tokens:** 35.5k / 1m (4%)

| Category | Tokens | Percentage |
|----------|--------|------------|
| System prompt | 2.3k | 0.2% |
| System tools | 14.6k | 1.5% |
| System tools (deferred) | 20.5k | 2.1% |
| Custom agents | 985 | 0.1% |
| Memory files | 11.5k | 1.2% |
| Skills | 6.1k | 0.6% |
| Messages | 10 | 0.0% |
| Free space | 931.5k | 93.1% |
| Autocompact buffer | 33k | 3.3% |

### Memory Files

| Type | Path | Tokens |
|------|------|--------|
| User | /example/CLAUDE.md | 11.5k |
`;

const interactive = `
 Context Usage
 ⛁ ⛀ ⛀ ⛀   claude-opus-5 · 190k/1000k tokens (19%)

 ⛁ System prompt: 18k tokens (1.8%)
 ⛁ System tools: 12.5k tokens (1.3%)
 ⛁ Memory files: 4k tokens (0.4%)
   └ CLAUDE.md: 4k tokens
 ⛁ Messages: 155.5k tokens (15.5%)
 ⛶ Free space: 760k (76%)
 ⛝ Autocompact buffer: 50k tokens (5%)
`;

describe('parseContextReadout', () => {
  it('reads the print-mode table, leaving out deferred rows and the breakdown tables', () => {
    const result = parseContextReadout(printMode);

    expect(result).toMatchObject({ ok: true, readout: { contextNow: 35_500 } });
    // 2.3k + 14.6k + 985 + 11.5k + 6.1k
    expect(result.ok && result.readout.baseline).toBe(35_485);
  });

  it('reads the interactive lines and skips the lines under a category', () => {
    const result = parseContextReadout(interactive);

    expect(result.ok && result.readout.contextNow).toBe(190_000);
    expect(result.ok && result.readout.baseline).toBe(34_500);
  });

  it('adds up the rows when there is no header', () => {
    const result = parseContextReadout(
      'System prompt: 10k tokens\nMessages: 90k tokens\nFree space: 800k tokens',
    );

    expect(result.ok && result.readout.contextNow).toBe(100_000);
    expect(result.ok && result.readout.baseline).toBe(10_000);
  });

  it('leaves the baseline alone when there are no system or tool rows', () => {
    const result = parseContextReadout('Messages: 90k tokens');

    expect(result.ok && result.readout.contextNow).toBe(90_000);
    expect(result.ok && result.readout.baseline).toBeNull();
    expect(result.ok && result.readout.summary).toContain('baseline prefix is unchanged');
  });

  it('tolerates Windows line endings and stray formatting', () => {
    const result = parseContextReadout(
      '**Tokens:** 12k / 200k (6%)\r\n| **Messages** | 12k | 6% |\r\n',
    );

    expect(result.ok && result.readout.contextNow).toBe(12_000);
  });

  it('says what to paste when it cannot read anything', () => {
    expect(parseContextReadout('')).toEqual({ ok: false, error: NO_READOUT_MESSAGE });
    expect(parseContextReadout('hello there\n12 apples')).toEqual({
      ok: false,
      error: NO_READOUT_MESSAGE,
    });
    expect(parseContextReadout('Free space: 800k tokens')).toEqual({
      ok: false,
      error: NO_READOUT_MESSAGE,
    });
  });

  it('ignores lines that only look like a label and a number', () => {
    expect(parseContextReadout('Total: 5\nfoo: 12 tokens')).toEqual({
      ok: false,
      error: NO_READOUT_MESSAGE,
    });
    const mixed = parseContextReadout('foo: 500k tokens\nMessages: 90k tokens');

    expect(mixed.ok && mixed.readout.contextNow).toBe(90_000);
  });

  it('does not count detail tables when the paste has no header total', () => {
    const result = parseContextReadout(
      '| Category | Tokens |\n| System prompt | 2k |\n| Messages | 30k |\n\n| Tool | Tokens |\n| Bash | 200 |\n| Read | 300 |',
    );

    expect(result.ok && result.readout.contextNow).toBe(32_000);
  });

  it('reports the value the page will use when it is below the field minimum', () => {
    const result = parseContextReadout('Messages: 10 tokens');

    expect(result.ok && result.readout.contextNow).toBe(1_000);
  });
});
