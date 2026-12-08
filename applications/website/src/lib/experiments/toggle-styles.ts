/**
 * The one look for a choice between two or three options: joined segments in a bordered track,
 * with the chosen one filled in the site's purple. Only the look is shared. Each page keeps its
 * own markup, so a pair of radio buttons stays radio buttons and a pair of pressed buttons stays
 * pressed buttons.
 */
export const toggleTrack =
  'overflow-hidden rounded-md border border-slate-300 dark:border-slate-600';

const option =
  'cursor-pointer border-l border-slate-300 px-3 py-2 text-center text-sm font-semibold transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 disabled:cursor-not-allowed has-disabled:cursor-not-allowed dark:border-slate-600';

// The focus ring is drawn inside the segment, so it takes a color that shows on that segment's fill.
const chosen =
  'bg-primary-600 text-white outline-white dark:bg-primary-500 dark:text-slate-950 dark:outline-slate-950';

const notChosen =
  'outline-primary-600 dark:outline-primary-400 bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

/** The classes for one segment. `selected` is whether it is the chosen option. */
export const toggleOption = (selected: boolean): string =>
  `${option} ${selected ? chosen : notChosen}`;
