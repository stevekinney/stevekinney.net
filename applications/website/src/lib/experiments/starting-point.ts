/**
 * The ways a page can start: with its sample, or with nothing. A reader's own material comes in
 * through the page's drop zone or paste box, which is open on the page and needs no button.
 */
export type StartingPointKind = 'sample' | 'blank';

/**
 * The words every experiment uses for these choices, so a reader meets the same label for the
 * same action on every page.
 */
export const startingPointLabels: Record<StartingPointKind, string> = {
  sample: 'Load the sample',
  blank: 'Start blank',
};

/**
 * The line a page announces after a choice, such as `Loaded the sample skill.`. `noun` is what the
 * page edits or reads, in lower case and singular: `skill`, `agent`, `workflow`, `readout`.
 */
export const startingPointMessage = (kind: StartingPointKind, noun: string): string => {
  switch (kind) {
    case 'sample':
      return `Loaded the sample ${noun}.`;
    case 'blank':
      return `Started a blank ${noun}.`;
  }
};

/** The group's accessible name, such as `Starting point for the skill`. */
export const startingPointGroupLabel = (noun: string): string => `Starting point for the ${noun}`;
