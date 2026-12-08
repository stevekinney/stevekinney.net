import { describe, expect, it } from 'vitest';

import { readPastedAgent } from './pasted-agent';

describe('readPastedAgent', () => {
  it('reads frontmatter as a Claude Code file', () => {
    expect(readPastedAgent('---\nname: a\n---\nBody')).toMatchObject({
      ok: true,
      path: 'pasted-agent.md',
    });
  });

  it('reads key = value lines and tables as a Codex file', () => {
    expect(readPastedAgent('name = "a"\ndescription = "b"')).toMatchObject({
      ok: true,
      path: 'pasted-agent.toml',
    });
    expect(readPastedAgent('[skills]\nenabled = true')).toMatchObject({
      ok: true,
      path: 'pasted-agent.toml',
    });
  });

  it('tolerates a byte-order mark, Windows line endings, and leading blank lines', () => {
    const result = readPastedAgent('﻿\r\n\r\n---\r\nname: a\r\n---\r\nBody\r\n');

    expect(result).toEqual({
      ok: true,
      path: 'pasted-agent.md',
      text: '---\nname: a\n---\nBody\n',
    });
  });

  it('removes a code fence around the whole file', () => {
    const result = readPastedAgent('```markdown\n---\nname: a\n---\nBody\n```');

    expect(result).toEqual({
      ok: true,
      path: 'pasted-agent.md',
      text: '---\nname: a\n---\nBody\n',
    });
  });

  it('asks for text when nothing was pasted', () => {
    expect(readPastedAgent('  \n ')).toEqual({
      ok: false,
      message: 'Paste the contents of an agent file first.',
    });
  });

  it('says what an agent file looks like when the text is neither format', () => {
    const result = readPastedAgent('You are a helpful reviewer.');

    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain('doesn’t look like an agent file');
  });
});
