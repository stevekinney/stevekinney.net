import { normalQuantile, tQuantile } from './t-distribution';

/** The planner's fixed settings: a two-sided 5% test that catches a real difference 80% of the time. */
const ALPHA = 0.05;
const POWER = 0.8;

/**
 * How many tasks it takes to detect a difference of `delta` 80% of the time
 * at α = 0.05. It is the smallest n where
 *
 * - unpaired, per condition: n ≥ 2 × (t₁₋α/₂ + t_power)² × σ² / δ², with 2(n − 1) degrees of freedom
 * - paired, in tasks: n ≥ (t₁₋α/₂ + t_power)² × σ_d² / δ², with n − 1 degrees of freedom
 *
 * The t quantiles match the interval the verdict uses, so a handful of tasks
 * isn't planned as if it had a normal curve's certainty. `sigma` is each
 * group's spread when unpaired, and the spread of the per-task differences
 * when paired. The answer is at least two, and at least one more than the
 * `entered` tasks already collected, because a plan that asks for no more data
 * than you have can't be the way out of "can't tell". Null when there's no
 * spread or no difference to plan for.
 */
export const plannedTasks = (
  sigma: number,
  delta: number,
  paired: boolean,
  entered = 0,
): number | null => {
  if (!(sigma > 0) || !(delta > 0)) return null;

  const factor = ((paired ? 1 : 2) * sigma * sigma) / (delta * delta);
  const z = normalQuantile(1 - ALPHA / 2) + normalQuantile(POWER);
  const normalEstimate = z * z * factor;
  if (!Number.isFinite(normalEstimate)) return null;

  // t quantiles never fall below the normal ones, so the normal estimate is a floor.
  // A value a hair above a whole number from floating point shouldn't cost a whole task.
  let n = Math.max(2, Math.floor(entered) + 1, Math.ceil(normalEstimate - 1e-9));

  for (let step = 0; step < 500; step += 1) {
    const degreesOfFreedom = paired ? n - 1 : 2 * (n - 1);
    const t = tQuantile(1 - ALPHA / 2, degreesOfFreedom) + tQuantile(POWER, degreesOfFreedom);
    if (n >= t * t * factor - 1e-9) return n;
    n += 1;
  }

  return n;
};
