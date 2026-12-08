import { describe, expect, it } from 'vitest';

import { relatedExperiments, experimentSlugFromPath } from './related-experiments';
import { experiments } from './registry';

const slugs = experiments.map((experiment) => experiment.slug);

describe('related experiments', () => {
  it('has an entry for every experiment and none for a missing one', () => {
    expect(Object.keys(relatedExperiments).sort()).toEqual([...slugs].sort());
  });

  it.each(slugs)('%s links to two or three real experiments, never itself', (slug) => {
    const related = relatedExperiments[slug] ?? [];
    const targets = related.map((link) => link.slug);

    expect(related.length).toBeGreaterThanOrEqual(2);
    expect(related.length).toBeLessThanOrEqual(3);
    expect(targets).not.toContain(slug);
    expect(new Set(targets).size).toBe(targets.length);
    for (const target of targets) expect(slugs, `${slug} links to ${target}`).toContain(target);
    for (const link of related) expect(link.reason.trim().length).toBeGreaterThan(10);
  });
});

describe('experimentSlugFromPath', () => {
  it('reads the slug from an experiment page', () => {
    expect(experimentSlugFromPath('/experiments/skill-editor')).toBe('skill-editor');
    expect(experimentSlugFromPath('/experiments/skill-editor/')).toBe('skill-editor');
  });

  it('has none for the index or any other page', () => {
    expect(experimentSlugFromPath('/experiments')).toBeNull();
    expect(experimentSlugFromPath('/experiments/')).toBeNull();
    expect(experimentSlugFromPath('/writing/x')).toBeNull();
    expect(experimentSlugFromPath('/experiments/a/b')).toBeNull();
  });
});
