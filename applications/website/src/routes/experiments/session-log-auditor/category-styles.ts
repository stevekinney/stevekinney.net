/**
 * Colors for categories. A category always carries its label too, so color is
 * never the only way to tell two apart. Class names are written out in full so
 * Tailwind finds them.
 */
export type CategoryStyle = { fill: string; swatch: string };

const known: Record<string, CategoryStyle> & { unclassified: CategoryStyle } = {
  'floor: missing tool': {
    fill: 'fill-amber-600 dark:fill-amber-400',
    swatch: 'bg-amber-600 dark:bg-amber-400',
  },
  'floor: shell option': {
    fill: 'fill-teal-600 dark:fill-teal-400',
    swatch: 'bg-teal-600 dark:bg-teal-400',
  },
  'floor: environment': {
    fill: 'fill-rose-600 dark:fill-rose-400',
    swatch: 'bg-rose-600 dark:bg-rose-400',
  },
  'floor: CLI mismatch': {
    fill: 'fill-blue-600 dark:fill-blue-400',
    swatch: 'bg-blue-600 dark:bg-blue-400',
  },
  'floor: permissions': {
    fill: 'fill-orange-900 dark:fill-orange-300',
    swatch: 'bg-orange-900 dark:bg-orange-300',
  },
  'floor or task (ask)': {
    fill: 'fill-lime-600 dark:fill-lime-400',
    swatch: 'bg-lime-600 dark:bg-lime-400',
  },
  harness: {
    fill: 'fill-cyan-600 dark:fill-cyan-400',
    swatch: 'bg-cyan-600 dark:bg-cyan-400',
  },
  unclassified: {
    fill: 'fill-slate-400 dark:fill-slate-500',
    swatch: 'bg-slate-400 dark:bg-slate-500',
  },
};

/** The style for a category, or the unclassified one for a category the rules don't name. */
export const categoryStyle = (category: string): CategoryStyle =>
  known[category] ?? known.unclassified;
