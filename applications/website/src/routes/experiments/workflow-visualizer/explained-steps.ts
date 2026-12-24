import type { Step } from './workflow-model';

/**
 * The explanation a step carries, or `null` when it has none. Steps that share a key would show the
 * same sentence.
 */
const explanationKey = (step: Step): string | null => {
  switch (step.kind) {
    case 'fan-out':
      return `fan-out:${step.via}`;
    case 'pipeline':
    case 'workflow':
      return step.kind;
    case 'branch':
      return step.arms.some(({ kind }) => kind === 'else' || kind === 'default') ? null : 'branch';
    default:
      return null;
  }
};

/** The lists of steps drawn inside a step, from top to bottom. */
const nestedSteps = (step: Step): readonly (readonly Step[])[] => {
  switch (step.kind) {
    case 'phase':
    case 'loop':
    case 'helper':
      return [step.steps];
    case 'parallel':
      return step.branches.map(({ steps }) => steps);
    case 'fan-out':
      return [step.branch];
    case 'pipeline':
      return step.stages.map(({ steps }) => steps);
    case 'branch':
      return step.arms.map(({ steps }) => steps);
    case 'try':
      return [step.steps, step.handler?.steps ?? [], step.finalizer ?? []];
    default:
      return [];
  }
};

/**
 * The ids of the steps that show their explanation: the first of each kind, from top to bottom.
 * Later ones do the same thing, so repeating the sentence would only make the diagram longer.
 */
export const explainedSteps = (steps: readonly Step[]): ReadonlySet<string> => {
  const seen = new Set<string>();
  const explained = new Set<string>();

  const visit = (list: readonly Step[]): void => {
    for (const step of list) {
      const key = explanationKey(step);
      if (key !== null && !seen.has(key)) {
        seen.add(key);
        explained.add(step.id);
      }
      for (const nested of nestedSteps(step)) visit(nested);
    }
  };

  visit(steps);

  return explained;
};
