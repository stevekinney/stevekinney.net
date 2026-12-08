/** Where a reader of one experiment goes next, and why. */
export type RelatedExperiment = {
  /** The target experiment's slug, such as `model-calculator`. */
  slug: string;
  /** One sentence that says what the reader does there, starting with a verb or a noun, not "This". */
  reason: string;
};

/**
 * Every experiment, with the two or three others a reader would use next. The experiments page
 * layout shows these at the end of each page, so a page never lists its own. A unit test checks
 * that every experiment has an entry and every target exists.
 */
export const relatedExperiments: Record<string, readonly RelatedExperiment[]> = {
  'agent-editor': [
    { slug: 'skill-editor', reason: 'Write the skills your agent loads, with the same checks.' },
    { slug: 'hook-explorer', reason: 'See what a hook receives when your agent calls a tool.' },
    { slug: 'workflow-visualizer', reason: 'Draw the workflow that runs your agents.' },
  ],
  'compact-or-clear': [
    {
      slug: 'usable-evidence-budget',
      reason: 'See how much of the window is spoken for before you start.',
    },
    { slug: 'model-calculator', reason: 'Price the same tokens on every model.' },
    {
      slug: 'delegation-economics',
      reason: 'Compare the cost of splitting the work across agents.',
    },
  ],
  'delegation-economics': [
    { slug: 'model-calculator', reason: 'Price the tokens each worker uses on every model.' },
    { slug: 'workflow-visualizer', reason: 'Draw the fan-out your own workflow script makes.' },
    { slug: 'compact-or-clear', reason: 'Decide whether to compact a long context instead.' },
  ],
  'design-tokens': [
    { slug: 'skill-editor', reason: 'Turn your design rules into a skill your agent follows.' },
    { slug: 'agent-editor', reason: 'Write a subagent that reviews changes against your tokens.' },
  ],
  'hook-explorer': [
    { slug: 'agent-editor', reason: 'Write the subagent whose tool calls your hook guards.' },
    { slug: 'skill-editor', reason: 'Write the skill that tells the agent which hook to expect.' },
    {
      slug: 'session-log-auditor',
      reason: 'Find the failures a hook could stop in your sessions.',
    },
  ],
  'measurement-noise': [
    {
      slug: 'session-log-auditor',
      reason: 'Check your own sessions for failures that skew a comparison.',
    },
    {
      slug: 'delegation-economics',
      reason: 'See what splitting work costs before you measure it.',
    },
  ],
  'model-calculator': [
    {
      slug: 'compact-or-clear',
      reason: 'Check whether compacting or switching models pays for itself.',
    },
    {
      slug: 'session-log-auditor',
      reason: 'Find which failures in the same sessions cost you most.',
    },
    {
      slug: 'delegation-economics',
      reason: 'See what fanning out across subagents adds to the bill.',
    },
  ],
  'session-log-auditor': [
    { slug: 'model-calculator', reason: 'Price the same sessions on every model.' },
    { slug: 'hook-explorer', reason: 'Write a hook that stops a failure you keep hitting.' },
    { slug: 'measurement-noise', reason: 'Check whether a difference between two setups is real.' },
  ],
  'skill-editor': [
    { slug: 'agent-editor', reason: 'Write the subagent that uses your skill.' },
    { slug: 'hook-explorer', reason: 'See what a hook receives when a skill runs a tool.' },
    {
      slug: 'usable-evidence-budget',
      reason: 'See what your skill descriptions cost in context every session.',
    },
  ],
  'usable-evidence-budget': [
    { slug: 'compact-or-clear', reason: 'Decide when to compact once the window fills.' },
    {
      slug: 'skill-editor',
      reason: 'Shorten a skill description that takes context every session.',
    },
  ],
  'workflow-visualizer': [
    { slug: 'agent-editor', reason: 'Write the subagents your workflow calls.' },
    { slug: 'delegation-economics', reason: 'See how much faster, and costlier, your fan-out is.' },
  ],
};

/** The experiment slug in a pathname such as `/experiments/skill-editor/`, or null for any other. */
export const experimentSlugFromPath = (pathname: string): string | null => {
  const match = /^\/experiments\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(pathname);

  return match?.[1] ?? null;
};
