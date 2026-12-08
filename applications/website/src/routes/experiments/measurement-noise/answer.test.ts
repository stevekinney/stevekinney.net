import { describe, expect, it } from 'vitest';

import { answerFor } from './answer';
import { compare, EXAMPLE } from './compare';

const answer = (a: readonly number[], b: readonly number[], paired: boolean) =>
  answerFor(compare(a, b, paired)!);

describe('the plain answer', () => {
  it('says B is faster, with the interval, when the paired example is distinguishable', () => {
    const result = answer(EXAMPLE.a, EXAMPLE.b, true);

    expect(result.headline).toBe('B is 3.83–10.17 minutes faster per task than A.');
    expect(result.tone).toBe('good');
  });

  it('says it cannot tell for the unpaired example, with the task count and the pairing tip', () => {
    const result = answer(EXAMPLE.a, EXAMPLE.b, false);

    expect(result.headline).toBe('Can’t tell yet whether B is faster.');
    expect(result.tone).toBe('caution');
    expect(result.detail).toContain('B being 13.6 minutes slower to 27.6 minutes faster');
    expect(result.steps?.[0]).toContain('65 tasks per condition');
    expect(result.steps?.[1]).toContain('both ways');
  });

  it('does not suggest pairing when the tasks are already paired', () => {
    const result = answer([11, 12, 13], [10, 10, 10], true);

    expect(result.steps).toHaveLength(1);
    expect(result.steps?.[0]).toContain('each done both ways');
  });

  it('names B slower, as a caution, when B is clearly slower', () => {
    const result = answer([35, 46, 26, 60, 38], [40, 55, 30, 70, 45], true);

    expect(result.headline).toBe('B is 3.83–10.17 minutes slower per task than A.');
    expect(result.tone).toBe('caution');
  });

  it('does not claim a gap when there is no spread', () => {
    const result = answer([40, 30], [35, 25], true);

    expect(result.headline).toBe('Can’t tell yet whether B is faster.');
    expect(result.detail).toContain('no spread');
  });
});
