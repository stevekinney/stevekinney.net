/** What "Start blank" puts in the editor: the `meta` block Claude Code requires, and nothing else. */
export const blankWorkflow = `export const meta = { name: 'my-workflow', description: 'Say what this workflow does' };\n`;

/** Files saved by some Windows editors begin with an invisible byte-order mark that breaks `meta`. */
export const stripByteOrderMark = (text: string): string =>
  text.startsWith('\uFEFF') ? text.slice(1) : text;

const fencedBlock = /^(?:```|~~~)[\w+-]*[ \t]*\r?\n([\s\S]*?)\r?\n?(?:```|~~~)$/;

/**
 * A script copied out of documentation or a chat arrives wrapped in a Markdown code fence, which
 * is not JavaScript. Returns the script inside a single fence that wraps the whole text, or `null`
 * when the text isn't one fenced block, so ordinary scripts are never touched.
 */
export const stripCodeFence = (text: string): string | null => {
  const match = fencedBlock.exec(stripByteOrderMark(text).trim());
  const inner = match?.[1];

  if (inner === undefined || inner.trim() === '' || /^(?:```|~~~)/m.test(inner)) return null;

  return `${inner.replace(/\s+$/, '')}\n`;
};
