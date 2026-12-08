import { describe, expect, it } from 'vitest';

import { cleanPayload, detectEvent } from './pasted-payload';

const events = ['PreToolUse', 'Stop', 'SessionStart'];

describe('cleanPayload', () => {
  it('removes a byte-order mark and surrounding space', () => {
    expect(cleanPayload('﻿  {"a":1}\n')).toBe('{"a":1}');
  });

  it('unwraps a Markdown code fence', () => {
    expect(cleanPayload('```json\n{ "a": 1 }\n```')).toBe('{ "a": 1 }');
    expect(cleanPayload('```\n{ "a": 1 }\n```\n')).toBe('{ "a": 1 }');
  });

  it('leaves plain JSON and broken text alone', () => {
    expect(cleanPayload('{ "a": ')).toBe('{ "a":');
  });
});

describe('detectEvent', () => {
  it('names another event the payload says it is for', () => {
    expect(detectEvent('{ "hook_event_name": "Stop" }', events, 'PreToolUse')).toBe('Stop');
  });

  it('reads through a code fence', () => {
    expect(detectEvent('```json\n{ "hook_event_name": "Stop" }\n```', events, 'PreToolUse')).toBe(
      'Stop',
    );
  });

  it('says nothing when it matches, is unknown, or is not an object', () => {
    expect(detectEvent('{ "hook_event_name": "Stop" }', events, 'Stop')).toBeNull();
    expect(detectEvent('{ "hook_event_name": "Nope" }', events, 'Stop')).toBeNull();
    expect(detectEvent('{ "hook_event_name": 4 }', events, 'Stop')).toBeNull();
    expect(detectEvent('[1]', events, 'Stop')).toBeNull();
    expect(detectEvent('{ "broken": ', events, 'Stop')).toBeNull();
  });
});
