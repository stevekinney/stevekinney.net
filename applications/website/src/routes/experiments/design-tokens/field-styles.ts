/** Shared by every text box and select on the page. */
export const fieldClasses =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-primary-600 aria-invalid:border-red-600 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:focus-visible:ring-primary-400 dark:aria-invalid:border-red-400';

export const labelClasses = 'block text-sm font-semibold text-slate-700 dark:text-slate-200';

export const headingClasses = 'text-xl font-bold text-slate-900 dark:text-white';

/**
 * The widest a paragraph gets. A `ch` is the width of a zero, which is wider than the average
 * letter in the site's font, so 52ch holds about 75 characters; Tailwind's `max-w-prose` (65ch)
 * holds over 90.
 */
export const measureClasses = 'max-w-[52ch]';

/** Body text keeps to a readable measure, so a full-width section does not run one line across it. */
export const bodyClasses = `${measureClasses} text-sm text-slate-600 dark:text-slate-300`;

export const errorClasses = 'text-sm text-red-700 dark:text-red-400';
