import { describe, expect, it } from 'vitest';

import { floorExplainers } from './floor-explainers';

describe('floorExplainers', () => {
  it('attributes every example that quotes a count of three digits or more to the author', () => {
    const counted = Object.values(floorExplainers)
      .flatMap((explainer) => explainer.examples)
      .filter((line) => /\d{3,}/.test(line));

    expect(counted.length).toBeGreaterThan(0);

    for (const line of counted) expect(line).toMatch(/^In the author’s sessions: /);
  });
});
