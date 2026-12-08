import { describe, expect, it } from 'vitest';

import {
  createSessionEstimator,
  createTimeCollector,
  estimateFill,
  IDLE_GAP_MINUTES,
} from './session-estimate';
import type { SessionEstimate } from './session-estimate';

const at = (minute: number): string =>
  new Date(Date.UTC(2026, 9, 4, 12, 0, 0) + minute * 60_000).toISOString();

const assistant = (id: string, minute: number, output: number): string =>
  JSON.stringify({
    type: 'assistant',
    sessionId: 'session-1',
    requestId: `request-${id}`,
    timestamp: at(minute),
    message: {
      id,
      model: 'claude-sonnet-5-5',
      role: 'assistant',
      usage: { input_tokens: 10, output_tokens: output },
    },
  });

const estimate = (files: Record<string, string[]>): SessionEstimate => {
  const estimator = createSessionEstimator();

  for (const [name, lines] of Object.entries(files)) {
    const reader = estimator.readFile(name);
    lines.forEach(reader.addLine);
    reader.finish();
  }

  return estimator.summarize();
};

describe('createTimeCollector', () => {
  it('counts the minutes between lines, and skips a stretch longer than the idle gap', () => {
    const collector = createTimeCollector();

    for (const minute of [0, 3, 6, 6 + IDLE_GAP_MINUTES + 20, 6 + IDLE_GAP_MINUTES + 22]) {
      collector.addLine(`{"timestamp":"${at(minute)}"}`);
    }

    const times = collector.summarize();

    expect(times.stamped).toBe(5);
    expect(times.activeMinutes).toBeCloseTo(8);
    expect(times.spanMinutes).toBeCloseTo(33);
  });

  it('ignores lines with no time, a timestamp quoted inside a string, and unreadable times', () => {
    const collector = createTimeCollector();

    collector.addLine('{"type":"user"}');
    collector.addLine('{"text":"\\"timestamp\\":\\"2026-10-04T12:00:00Z\\""}');
    collector.addLine('{"timestamp":"2026-13-99T99:99:99Z"}');
    collector.addLine('not json at all');

    expect(collector.summarize()).toEqual({ stamped: 0, spanMinutes: 0, activeMinutes: 0 });
  });

  it('merges overlapping files into one timeline', () => {
    const collector = createTimeCollector();

    for (const minute of [0, 2, 4]) collector.addLine(`{"timestamp":"${at(minute)}"}`);
    for (const minute of [1, 3, 5]) collector.addLine(`{"timestamp":"${at(minute)}"}`);

    expect(collector.summarize().activeMinutes).toBeCloseTo(5);
  });
});

describe('createSessionEstimator', () => {
  it('reads minutes and output tokens from one pass over messy files', () => {
    const result = estimate({
      'a.jsonl': [assistant('1', 0, 1_000), 'not json', assistant('2', 4, 3_000)],
      'notes.jsonl': ['{"hello":"world"}'],
    });

    expect(result.sessions).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.outputTokens).toBe(4_000);
    expect(result.times.activeMinutes).toBeCloseTo(4);
  });

  it('leaves a file that is not a session out of the minutes, even when its lines carry times', () => {
    const stray = (minute: number): string => JSON.stringify({ timestamp: at(minute), note: 'x' });
    const result = estimate({
      'a.jsonl': [assistant('1', 0, 1_000), assistant('2', 4, 3_000)],
      'export.jsonl': [stray(8), stray(12), stray(16), stray(20)],
    });

    expect(result.sessions).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.times.stamped).toBe(2);
    expect(result.times.activeMinutes).toBeCloseTo(4);
  });
});

describe('estimateFill', () => {
  it('fills the minutes and shares the output across the workers', () => {
    const fill = estimateFill(
      estimate({ 'a.jsonl': [assistant('1', 0, 8_000), assistant('2', 40, 12_000)] }),
      4,
    );

    // The 40 minute gap is past the idle limit, so only the lines themselves are active.
    expect(fill.patch.outputTokens).toBe(5_000);
    expect(fill.message).toContain('Read 1 session');
    expect(fill.message).toContain('still your estimates');
  });

  it('rounds the active minutes into the task minutes box', () => {
    const fill = estimateFill(
      estimate({
        'a.jsonl': [assistant('1', 0, 100), assistant('2', 4, 100), assistant('3', 8.4, 100)],
      }),
      1,
    );

    expect(fill.patch.soloMinutes).toBe(8);
    expect(fill.patch.outputTokens).toBe(300);
  });

  it('holds minutes to the box limit', () => {
    const lines = Array.from({ length: 200 }, (_, index) => assistant(String(index), index * 4, 1));

    expect(estimateFill(estimate({ 'a.jsonl': lines }), 1).patch.soloMinutes).toBe(600);
  });

  it('says so when the output per worker is capped', () => {
    const fill = estimateFill(estimate({ 'a.jsonl': [assistant('1', 0, 1_200_000)] }), 4);

    expect(fill.patch.outputTokens).toBe(200_000);
    expect(fill.message).toContain('Output per worker is capped at 200K');
  });

  it('does not mention a cap when the values fit', () => {
    const fill = estimateFill(estimate({ 'a.jsonl': [assistant('1', 0, 8_000)] }), 4);

    expect(fill.message).not.toContain('capped');
  });

  it('changes nothing and says why when no file looks like a session', () => {
    const fill = estimateFill(estimate({ 'a.jsonl': ['hello'] }), 4);

    expect(fill.patch).toEqual({});
    expect(fill.message).toContain('didn’t look like');
  });

  it('changes nothing when a session has no times or output', () => {
    const fill = estimateFill(
      estimate({
        'a.jsonl': [
          JSON.stringify({
            type: 'assistant',
            sessionId: 's',
            requestId: 'r',
            message: { id: 'm', model: 'claude-sonnet-5-5', role: 'assistant', usage: {} },
          }),
        ],
      }),
      4,
    );

    expect(fill.patch).toEqual({});
  });
});
