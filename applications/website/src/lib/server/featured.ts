import { experiments } from '$lib/experiments/registry';
import { getProjectIndex } from '$lib/server/content';

/** The few the home page shows, in this order. The index pages list the rest. */
const featuredProjects = ['weft', 'cinder', 'octavian', 'temporal-mcp'];
const featuredExperiments = [
  'model-calculator',
  'workflow-visualizer',
  'session-log-auditor',
  'design-tokens',
];

/** Picks entries in the order named. A slug that matches nothing fails the build. */
export const pickBySlug = <Entry extends { slug: string }>(
  entries: Entry[],
  slugs: string[],
): Entry[] =>
  slugs.map((slug) => {
    const entry = entries.find((candidate) => candidate.slug === slug);
    if (!entry) throw new Error(`The home page features "${slug}", which does not exist.`);
    return entry;
  });

export const getFeaturedProjects = () => pickBySlug(getProjectIndex(), featuredProjects);

export const getFeaturedExperiments = () => pickBySlug(experiments, featuredExperiments);
