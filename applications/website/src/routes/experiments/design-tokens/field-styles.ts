/** Shared by every text box and select on the page. */
export const fieldClasses =
  'rounded-md border border-slate-500 bg-white px-3 py-2 text-base text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-primary-600 aria-invalid:border-red-600 dark:border-slate-500 dark:bg-slate-800 dark:text-white dark:focus-visible:ring-primary-400 dark:aria-invalid:border-red-400';

export const labelClasses = 'block text-sm font-semibold text-slate-700 dark:text-slate-200';

export const headingClasses = 'text-xl font-bold text-balance text-slate-900 dark:text-white';

/**
 * The widest a paragraph gets: the same 768 pixels as the page's introduction, so every block of
 * prose on the page ends at one right edge.
 */
export const measureClasses = 'max-w-3xl';

/** A section's own prose, at the size the experiments index uses for its descriptions. */
export const bodyClasses = `${measureClasses} text-base text-slate-600 dark:text-slate-300`;

/** Help under one control. It sits in the control's column, so it needs no measure of its own. */
export const hintClasses = 'text-sm text-slate-600 dark:text-slate-300';

export const errorClasses = 'text-sm text-red-700 dark:text-red-400';
