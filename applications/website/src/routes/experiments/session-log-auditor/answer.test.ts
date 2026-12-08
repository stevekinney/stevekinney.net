import { describe, expect, it } from 'vitest';

import { analyze } from './analysis';
import { buildAnswer, fixFirst, headlineOf } from './answer';
import type { AuditData } from './audit-data';
import { readFixtures } from './fixture-reader';
import { readSample } from './sample';

const empty: AuditData = { ...readFixtures(), errors: [] };

describe('buildAnswer with the fixtures', () => {
  const analysis = analyze(readFixtures());

  it('says who owns the failures and what to fix first', () => {
    const answer = buildAnswer(analysis);

    expect(answer.headline).toBe(
      '60% of failed tool calls came from your environment, not the model.',
    );
    expect(answer.tone).toBe('problem');
    expect(answer.detail).toContain('3 failed tool calls out of 5, in 2 of 2 sessions');
    expect(answer.steps?.[0]).toMatch(
      /^A command the agent expected isn’t there \(2 sessions hit\)\./,
    );
  });

  it('keeps the same headline the page and the tools show', () => {
    expect(buildAnswer(analysis).headline).toBe(headlineOf(analysis));
  });
});

describe('buildAnswer with the sample', () => {
  const analysis = analyze(readSample());

  it('names at most three floor problems, most sessions first, each once', () => {
    const items = fixFirst(analysis);

    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(3);
    expect(new Set(items.map((item) => item.category)).size).toBe(items.length);
    expect(items.map((item) => item.sessions)).toEqual(
      [...items.map((item) => item.sessions)].sort((first, second) => second - first),
    );
    expect(buildAnswer(analysis).steps).toHaveLength(items.length);
  });

  it('carries no tone as the sample, because made-up sessions are nobody’s fault', () => {
    expect(buildAnswer(analysis).tone).toBe('problem');

    const answer = buildAnswer(analysis, true);
    expect(answer.tone).toBeUndefined();
    expect(answer.headline).toBe(buildAnswer(analysis).headline);
    expect(answer.steps).toEqual(buildAnswer(analysis).steps);
  });

  it('never puts transcript text in the answer', () => {
    const words = JSON.stringify(buildAnswer(analysis));

    for (const cluster of analysis.clusters) expect(words).not.toContain(cluster.signature);
  });
});

describe('buildAnswer without floor failures', () => {
  it('says there is nothing to fix when nothing failed', () => {
    const analysis = analyze(empty);
    const answer = buildAnswer(analysis);

    expect(analysis.floorShare).toBeNull();
    expect(answer.headline).toMatch(/^No failed tool calls in 2 sessions\.$/);
    expect(answer.tone).toBe('good');
    expect(answer.steps ?? []).toEqual([]);
  });

  it('says none came from the environment when every failure is classified as the harness or the task', () => {
    const data = readFixtures();
    const taskOnly: AuditData = {
      ...data,
      errors: data.errors
        .filter((error) => !/not found|no matches/i.test(error.message))
        .map((error) => ({
          ...error,
          message: '<tool_use_error> File has not been read yet',
          signature: '<tool_use_error> File has not been read yet',
        })),
    };
    const answer = buildAnswer(analyze(taskOnly));

    expect(answer.headline).toMatch(
      /^None of the \d+ failed tool calls? came from your environment\.$/,
    );
    expect(answer.tone).toBe('good');
  });
});

describe('buildAnswer when failures are ambiguous or unclassified', () => {
  const withMessage = (message: string, signature: string): AuditData => {
    const data = readFixtures();

    return {
      ...data,
      errors: data.errors.slice(0, 2).map((error) => ({ ...error, message, signature })),
    };
  };

  it('does not claim a clean environment when only an ask cluster exists', () => {
    const analysis = analyze(withMessage('ENOENT: no such file or directory', 'ENOENT: <path>'));

    expect(analysis.clusters.every((cluster) => cluster.category === 'floor or task (ask)')).toBe(
      true,
    );

    const answer = buildAnswer(analysis);

    expect(answer.headline).toBe('No failed tool calls matched a known environment problem.');
    expect(answer.tone).toBe('caution');
    expect(answer.steps?.length).toBeGreaterThan(0);
  });

  it('does not claim a clean environment when only unclassified clusters exist', () => {
    const analysis = analyze(withMessage('zzz qqq something odd', 'zzz qqq something odd'));

    expect(analysis.clusters.every((cluster) => cluster.category === 'unclassified')).toBe(true);

    const answer = buildAnswer(analysis);

    expect(answer.headline).toBe('No failed tool calls matched a known environment problem.');
    expect(answer.tone).toBe('caution');
  });
});
