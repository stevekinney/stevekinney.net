import type { SkillDocument } from './skill-document';

/** Whether two documents hold the same skill, so an edit that changes nothing adds no undo step. */
export const sameSkill = (first: SkillDocument, second: SkillDocument): boolean =>
  first === second || JSON.stringify(first) === JSON.stringify(second);

const differs = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) !== JSON.stringify(second);

const changedKey = (
  first: Record<string, unknown>,
  second: Record<string, unknown>,
): string | undefined =>
  [...new Set([...Object.keys(first), ...Object.keys(second)])].find((key) =>
    differs(first[key], second[key]),
  );

/**
 * Which field an edit touched, so typing in one field is one undo step instead of one per
 * keystroke. A change that spans fields, or none we can name, is its own group.
 */
export const editGroup = (before: SkillDocument, after: SkillDocument): string => {
  if (before.body !== after.body) return 'body';
  if (before.directoryName !== after.directoryName) return 'directory';

  const frontmatter = changedKey(before.frontmatter, after.frontmatter);
  if (frontmatter !== undefined) return `frontmatter.${frontmatter}`;

  const openai = changedKey(before.openai, after.openai);
  if (openai !== undefined) return `openai.${openai}`;

  const draft = changedKey(before.drafts, after.drafts);
  if (draft !== undefined) return `draft.${draft}`;

  return 'document';
};

export type HistoryShortcut = 'undo' | 'redo';

type ShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/**
 * Which history action a key press asks for: Ctrl or Cmd with Z undoes, adding Shift redoes, and
 * Ctrl with Y redoes. The page ignores it inside a text box, which has its own undo.
 */
export const historyShortcut = (event: ShortcutEvent): HistoryShortcut | null => {
  if (event.altKey) return null;

  const key = event.key.toLowerCase();
  if (key === 'z' && (event.ctrlKey || event.metaKey)) return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';

  return null;
};
