/**
 * An undo and redo history for a document that is replaced whole, such as an editor's draft. It is
 * a plain value, so a page keeps it in `$state.raw` and replaces it on every change:
 *
 * ```ts
 * let history = $state.raw(createHistory(initialDraft));
 * const edit = (next: Draft) => (history = recordEdit(history, next, { at: Date.now(), group: 'name' }));
 * const undoEdit = () => (history = undo(history));
 * ```
 */
export type EditHistory<T> = {
  /** What undo walks back through, oldest first. */
  readonly past: readonly T[];
  /** What the document is now. */
  readonly present: T;
  /** What redo walks forward through, the next redo first. */
  readonly future: readonly T[];
  /** When and for which field the last edit landed, so a quick follow-up joins it. */
  readonly lastEdit: { readonly at: number; readonly group: string } | null;
  readonly options: Required<HistoryOptions<T>>;
};

export type HistoryOptions<T> = {
  /** The most undo steps kept. The oldest are dropped past it. Defaults to 100. */
  limit?: number;
  /** Edits to the same group within this many milliseconds are one undo step. Defaults to 1000. */
  coalesceWithin?: number;
  /** Whether two documents are the same, so an edit that changes nothing adds no step. Defaults to `Object.is`. */
  equals?: (first: T, second: T) => boolean;
};

export const DEFAULT_HISTORY_LIMIT = 100;
export const DEFAULT_COALESCE_MILLISECONDS = 1000;

export const createHistory = <T>(present: T, options: HistoryOptions<T> = {}): EditHistory<T> => ({
  past: [],
  present,
  future: [],
  lastEdit: null,
  options: {
    limit: Math.max(1, options.limit ?? DEFAULT_HISTORY_LIMIT),
    coalesceWithin: options.coalesceWithin ?? DEFAULT_COALESCE_MILLISECONDS,
    equals: options.equals ?? Object.is,
  },
});

export type EditContext = {
  /** The time of the edit in milliseconds, such as `Date.now()`. Passed in so the history stays pure. */
  at: number;
  /**
   * Which field changed. Rapid edits to the same group, such as typing in one text box, become one
   * undo step. Leave it out for a whole-document change such as loading a sample, which is always its own step.
   */
  group?: string;
};

/**
 * Records `next` as the new present. An identical document changes nothing. Any edit clears what
 * redo would have brought back.
 */
export const recordEdit = <T>(
  history: EditHistory<T>,
  next: T,
  context: EditContext,
): EditHistory<T> => {
  if (history.options.equals(history.present, next)) return history;

  const { group } = context;
  const joinsLastEdit =
    group !== undefined &&
    history.lastEdit !== null &&
    history.lastEdit.group === group &&
    context.at - history.lastEdit.at <= history.options.coalesceWithin &&
    history.past.length > 0;
  const lastEdit = group === undefined ? null : { at: context.at, group };

  if (joinsLastEdit) return { ...history, present: next, future: [], lastEdit };

  return {
    ...history,
    past: [...history.past, history.present].slice(-history.options.limit),
    present: next,
    future: [],
    lastEdit,
  };
};

export const canUndo = <T>(history: EditHistory<T>): boolean => history.past.length > 0;
export const canRedo = <T>(history: EditHistory<T>): boolean => history.future.length > 0;

/** Steps back one. A later edit never joins the step undo returned to. */
export const undo = <T>(history: EditHistory<T>): EditHistory<T> => {
  if (history.past.length === 0) return history;

  const previous = history.past.at(-1);

  return {
    ...history,
    past: history.past.slice(0, -1),
    present: previous as T,
    future: [history.present, ...history.future],
    lastEdit: null,
  };
};

/** Steps forward one, after an undo. */
export const redo = <T>(history: EditHistory<T>): EditHistory<T> => {
  if (history.future.length === 0) return history;

  const [next, ...rest] = history.future;

  return {
    ...history,
    past: [...history.past, history.present].slice(-history.options.limit),
    present: next as T,
    future: rest,
    lastEdit: null,
  };
};
