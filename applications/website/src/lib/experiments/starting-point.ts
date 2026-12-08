/** The ways a page can start: with its sample, with nothing, or with the reader's own material. */
export type StartingPointKind = 'sample' | 'blank' | 'own';

/**
 * The words every experiment uses for these choices, so a reader meets the same label for the
 * same action on every page. `own` is the label of the button that points at the page's way to
 * bring material, such as a file drop zone or a paste box.
 */
export const startingPointLabels: Record<StartingPointKind, string> = {
  sample: 'Load the sample',
  blank: 'Start blank',
  own: 'Use your own',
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
    case 'own':
      return `Ready for your own ${noun}.`;
  }
};

/** The group's accessible name, such as `Starting point for the skill`. */
export const startingPointGroupLabel = (noun: string): string => `Starting point for the ${noun}`;
