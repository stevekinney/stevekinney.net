import type { PayloadKind } from './check';
import type { Tool } from './facts';

export type DraftStore = {
  /** The user's edit for this tool, event, and kind, or its sample when there is none. */
  get: (tool: Tool, event: string, kind: PayloadKind) => string;
  /** Remembers an edit so that switching away and back restores it. */
  edit: (tool: Tool, event: string, kind: PayloadKind, text: string) => void;
  /** Drops the edit and returns the sample. */
  reset: (tool: Tool, event: string, kind: PayloadKind) => string;
};

export const createDraftStore = (
  sampleFor: (tool: Tool, event: string, kind: PayloadKind) => string,
): DraftStore => {
  const edits = new Map<string, string>();
  const keyOf = (tool: Tool, event: string, kind: PayloadKind): string =>
    JSON.stringify([tool, event, kind]);

  return {
    get: (tool, event, kind) => edits.get(keyOf(tool, event, kind)) ?? sampleFor(tool, event, kind),
    edit: (tool, event, kind, text) => {
      edits.set(keyOf(tool, event, kind), text);
    },
    reset: (tool, event, kind) => {
      edits.delete(keyOf(tool, event, kind));

      return sampleFor(tool, event, kind);
    },
  };
};
