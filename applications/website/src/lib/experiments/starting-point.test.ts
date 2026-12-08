import { describe, expect, it } from 'vitest';

import {
  startingPointGroupLabel,
  startingPointLabels,
  startingPointMessage,
} from './starting-point';

describe('starting point wording', () => {
  it('uses one label per choice', () => {
    expect(startingPointLabels).toEqual({
      sample: 'Load the sample',
      blank: 'Start blank',
    });
  });

  it('says what happened in the same words on every page', () => {
    expect(startingPointMessage('sample', 'skill')).toBe('Loaded the sample skill.');
    expect(startingPointMessage('blank', 'agent')).toBe('Started a blank agent.');
  });

  it('names the group after what it starts', () => {
    expect(startingPointGroupLabel('workflow')).toBe('Starting point for the workflow');
  });
});
