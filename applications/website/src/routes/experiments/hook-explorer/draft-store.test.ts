import { describe, expect, it } from 'vitest';

import { createDraftStore } from './draft-store';

describe('createDraftStore', () => {
  const store = () => createDraftStore((tool, event, kind) => `sample:${tool}:${event}:${kind}`);

  it('starts every key at its sample', () => {
    expect(store().get('claude', 'Stop', 'input')).toBe('sample:claude:Stop:input');
  });

  it('keeps an edit when the user switches away and back', () => {
    const drafts = store();
    drafts.edit('claude', 'Stop', 'input', '{ "pasted": true }');

    expect(drafts.get('claude', 'PreToolUse', 'input')).toBe('sample:claude:PreToolUse:input');
    expect(drafts.get('claude', 'Stop', 'output')).toBe('sample:claude:Stop:output');
    expect(drafts.get('codex', 'Stop', 'input')).toBe('sample:codex:Stop:input');
    expect(drafts.get('claude', 'Stop', 'input')).toBe('{ "pasted": true }');
  });

  it('returns to the sample only when the draft is reset', () => {
    const drafts = store();
    drafts.edit('claude', 'Stop', 'input', 'x');

    expect(drafts.reset('claude', 'Stop', 'input')).toBe('sample:claude:Stop:input');
    expect(drafts.get('claude', 'Stop', 'input')).toBe('sample:claude:Stop:input');
  });

  it('moves an edit to another event and gives the old event its sample back', () => {
    const drafts = store();
    drafts.edit('claude', 'PreToolUse', 'input', '{ "hook_event_name": "Stop" }');

    drafts.move('claude', 'PreToolUse', 'Stop', 'input', '{ "hook_event_name": "Stop" }');

    expect(drafts.get('claude', 'PreToolUse', 'input')).toBe('sample:claude:PreToolUse:input');
    expect(drafts.get('claude', 'Stop', 'input')).toBe('{ "hook_event_name": "Stop" }');
  });

  it('moves only the one tool, event, and kind it is told to', () => {
    const drafts = store();
    drafts.edit('claude', 'PreToolUse', 'input', 'the paste, to be moved');
    drafts.edit('claude', 'PreToolUse', 'output', 'kept output');
    drafts.edit('codex', 'PreToolUse', 'input', 'kept codex');
    drafts.edit('claude', 'Stop', 'output', 'kept stop output');

    drafts.move('claude', 'PreToolUse', 'Stop', 'input', 'moved');

    expect(drafts.get('claude', 'PreToolUse', 'output')).toBe('kept output');
    expect(drafts.get('codex', 'PreToolUse', 'input')).toBe('kept codex');
    expect(drafts.get('claude', 'Stop', 'output')).toBe('kept stop output');
    expect(drafts.get('claude', 'Stop', 'input')).toBe('moved');
  });
});
