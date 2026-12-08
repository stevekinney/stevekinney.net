export type PastedAgent = { ok: true; path: string; text: string } | { ok: false; message: string };

const NOT_AN_AGENT =
  'That doesn’t look like an agent file. A Claude Code agent starts with `---` and a block of YAML, and a Codex agent is TOML, such as `name = "code-reviewer"`.';

/** A whole answer wrapped in a code fence, as copied from a chat or a README. */
const unfence = (text: string): string => {
  const fenced = /^```[\w-]*[ \t]*\n([\s\S]*?)\n```[ \t]*$/.exec(text);

  return fenced?.[1] ?? text;
};

/**
 * Reads pasted text as an agent file. It strips a byte-order mark, Windows line endings, blank
 * lines before the text, and a surrounding code fence, then decides from the text itself whether
 * it is a Claude Code `.md` file (YAML frontmatter) or a Codex `.toml` file. The `path` is only
 * there so the file reader picks the right format.
 */
export const readPastedAgent = (pasted: string): PastedAgent => {
  const unmarked = pasted.charCodeAt(0) === 0xfeff ? pasted.slice(1) : pasted;
  const normalized = unmarked.replace(/\r\n?/g, '\n').trim();

  if (normalized === '') {
    return { ok: false, message: 'Paste the contents of an agent file first.' };
  }

  const text = `${unfence(normalized).trim()}\n`;

  if (/^---[ \t]*\n/.test(text)) return { ok: true, path: 'pasted-agent.md', text };
  if (/^\s*(\[[^\]\n]+\]|[A-Za-z_][\w.-]*\s*=)/m.test(text)) {
    return { ok: true, path: 'pasted-agent.toml', text };
  }

  return { ok: false, message: NOT_AN_AGENT };
};
