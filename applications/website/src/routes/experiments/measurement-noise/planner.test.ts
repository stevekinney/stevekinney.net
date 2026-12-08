import { describe, expect, it } from 'vitest';

import { plannedTasks } from './planner';

describe('the sample-size sentence', () => {
  it('needs more than the normal approximation’s 63 per condition for σ = 10 and δ = 5', () => {
    expect(plannedTasks(10, 5, false)).toBeGreaterThan(63);
  });

  it('needs about half as many tasks paired, using the spread of the differences', () => {
    expect(plannedTasks(10, 5, true)).toBeGreaterThan(32);
    expect(plannedTasks(10, 5, true)).toBeLessThan(40);
  });

  it('asks for more tasks than the reader already has', () => {
    expect(plannedTasks(1, 50, true, 5)).toBe(6);
    expect(plannedTasks(1, 2, false, 8)).toBe(9);
  });

  it('never asks for fewer than two tasks', () => {
    expect(plannedTasks(1, 50, true)).toBe(2);
  });

  it('returns null when there is nothing to plan for', () => {
    expect(plannedTasks(10, 0, false)).toBeNull();
    expect(plannedTasks(0, 5, false)).toBeNull();
  });
});
