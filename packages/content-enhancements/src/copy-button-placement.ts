/** A row of copy buttons that a mouse reveals by hovering. A touch screen always shows it. */
export const ROW_CLASSES = [
  'flex',
  'flex-none',
  'gap-1',
  '[@media(hover:hover)]:opacity-0',
  'group-hover:opacity-100',
  'focus-within:opacity-100',
  'transition-opacity',
];

/**
 * Puts the row over the content's corner. On a touch screen it would never leave, and would hide
 * whatever is under it, so there it goes below the content and stays put as the content scrolls
 * sideways.
 */
export const FLOATING_CLASSES = [
  'absolute',
  'right-2',
  'top-2',
  'z-10',
  '[@media(hover:none)]:sticky',
  '[@media(hover:none)]:top-auto',
  '[@media(hover:none)]:right-auto',
  '[@media(hover:none)]:left-0',
  '[@media(hover:none)]:justify-end',
  '[@media(hover:none)]:pt-3',
];
