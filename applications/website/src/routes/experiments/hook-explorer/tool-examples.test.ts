import { describe, expect, it } from 'vitest';

import { applyToolExample, toolExamplesFor } from './tool-examples';

const bash = toolExamplesFor.claude[0]!;
const sample = '{ "session_id": "<session_id>", "tool_name": "<tool_name>", "tool_input": {} }';

describe('applyToolExample', () => {
  it('fills in the tool name and input and keeps the other fields', () => {
    const next = JSON.parse(applyToolExample(sample, sample, bash)!);

    expect(next.session_id).toBe('<session_id>');
    expect(next.tool_name).toBe('Bash');
    expect(next.tool_input.command).toBe('npm test');
    expect('tool_response' in next).toBe(false);
  });

  it('fills in tool_response only where the payload has one', () => {
    const withResponse = '{ "tool_name": "x", "tool_input": {}, "tool_response": {} }';
    const next = JSON.parse(applyToolExample(withResponse, withResponse, bash)!);

    expect(next.tool_response.stdout).toBe('Tests passed.');
  });

  it('keeps ids from a pasted payload', () => {
    const pasted = '```json\n{ "session_id": "abc", "tool_name": "Read", "tool_input": {} }\n```';

    expect(JSON.parse(applyToolExample(pasted, sample, bash)!).session_id).toBe('abc');
  });

  it('starts from the sample when the box is blank', () => {
    const next = JSON.parse(applyToolExample('  \n', sample, bash)!);

    expect(next.session_id).toBe('<session_id>');
  });

  it('refuses to replace text that is not a JSON object', () => {
    expect(applyToolExample('{ "broken": ', sample, bash)).toBeNull();
    expect(applyToolExample('[1, 2]', sample, bash)).toBeNull();
  });

  it('gives up when nothing is an object', () => {
    expect(applyToolExample('nope', 'also nope', bash)).toBeNull();
  });
});

describe('toolExamplesFor', () => {
  it('offers the examples Claude Code and Codex share, and more for Claude Code', () => {
    expect(toolExamplesFor.codex.map((example) => example.id)).toEqual(['bash']);
    expect(toolExamplesFor.claude.length).toBeGreaterThan(1);
  });
});
