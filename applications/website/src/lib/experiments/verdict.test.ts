import { describe, expect, it } from 'vitest';

import { describeVerdict, verdictToneLabels } from './verdict';
import type { Verdict } from './verdict';

const full: Verdict = {
  headline: 'Gemini Flash is the cheapest model that fits.',
  tone: 'good',
  detail: 'It costs $0.40 for this session.',
  steps: ['Pick it in the model menu.', 'Check the context limit first.'],
};

describe('describeVerdict', () => {
  it('returns the words the panel shows, with the tone spelled out', () => {
    expect(describeVerdict(full)).toEqual({
      headline: 'Gemini Flash is the cheapest model that fits.',
      tone: 'good',
      toneLabel: verdictToneLabels.good,
      detail: 'It costs $0.40 for this session.',
      steps: ['Pick it in the model menu.', 'Check the context limit first.'],
    });
  });

  it('uses null and an empty list for what a verdict leaves out', () => {
    expect(describeVerdict({ headline: 'Nothing entered yet.' })).toEqual({
      headline: 'Nothing entered yet.',
      tone: null,
      toneLabel: null,
      detail: null,
      steps: [],
    });
  });

  it('drops blank details and steps', () => {
    expect(
      describeVerdict({ headline: 'A', detail: '  ', steps: ['', ' ', 'Do it.'] }),
    ).toMatchObject({ detail: null, steps: ['Do it.'] });
  });

  it('returns verdict text without the inline code delimiters', () => {
    expect(
      describeVerdict({
        headline: 'Use `/model`.',
        detail: 'Keep `config.toml` open.',
        steps: ['Save `config.toml`.'],
      }),
    ).toMatchObject({
      headline: 'Use /model.',
      detail: 'Keep config.toml open.',
      steps: ['Save config.toml.'],
    });
  });
});
