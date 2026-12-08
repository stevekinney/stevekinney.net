import type { AgentDocument, Target } from './document';
import type { ClaudeSource } from './workbench';

/** Everything an undo has to put back: the document, which tool is chosen, and how it was loaded. */
export type EditorSnapshot = {
  agent: AgentDocument;
  target: Target;
  claudeSource: ClaudeSource | null;
  emptyAllowlist: boolean;
  pristine: boolean;
};

/** Whether two snapshots are the same, so an edit that changes nothing adds no undo step. */
export const sameSnapshot = (first: EditorSnapshot, second: EditorSnapshot): boolean =>
  first.target === second.target &&
  first.claudeSource === second.claudeSource &&
  first.emptyAllowlist === second.emptyAllowlist &&
  first.pristine === second.pristine &&
  JSON.stringify(first.agent) === JSON.stringify(second.agent);

const sharedKeys = ['fileName', 'name', 'description', 'model', 'body'] as const;

const differs = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) !== JSON.stringify(second);

/**
 * The one field an edit changed, such as `name` or `claude.permissionMode`, so typing in a box
 * becomes one undo step. It is `undefined` when several fields changed together, which makes the
 * edit a step of its own.
 */
export const changedGroup = (previous: AgentDocument, next: AgentDocument): string | undefined => {
  const changed: string[] = sharedKeys.filter((key) => differs(previous[key], next[key]));

  for (const target of ['claude', 'codex'] as const) {
    const keys = new Set([...Object.keys(previous[target]), ...Object.keys(next[target])]);
    for (const key of keys) {
      if (differs(previous[target][key], next[target][key])) changed.push(`${target}.${key}`);
    }
  }

  return changed.length === 1 ? changed[0] : undefined;
};

type ShortcutEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/**
 * Which undo shortcut a key press is: Cmd or Ctrl+Z, and Cmd or Ctrl+Shift+Z or Ctrl+Y for redo.
 * The page ignores it while focus is in a text field, which has an undo of its own.
 */
export const undoShortcut = (event: ShortcutEvent): 'undo' | 'redo' | null => {
  if (event.altKey || (!event.metaKey && !event.ctrlKey)) return null;

  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';

  return null;
};
