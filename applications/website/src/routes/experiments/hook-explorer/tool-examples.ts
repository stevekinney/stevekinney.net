import type { Tool } from './facts';
import { cleanPayload } from './pasted-payload';

/** A tool call a hook might see, with the values a real one carries. */
export type ToolExample = {
  id: string;
  /** The button's text. */
  label: string;
  toolName: string;
  toolInput: Record<string, unknown>;
  /** What `PostToolUse` carries back for this call. */
  toolResponse: Record<string, unknown>;
};

const claudeExamples: readonly ToolExample[] = [
  {
    id: 'bash',
    label: 'Bash',
    toolName: 'Bash',
    toolInput: { command: 'npm test', description: 'Run the tests' },
    toolResponse: { stdout: 'Tests passed.', stderr: '', interrupted: false },
  },
  {
    id: 'edit',
    label: 'Edit',
    toolName: 'Edit',
    toolInput: {
      file_path: '/project/src/index.ts',
      old_string: 'const retries = 1;',
      new_string: 'const retries = 3;',
    },
    toolResponse: { filePath: '/project/src/index.ts', success: true },
  },
  {
    id: 'write',
    label: 'Write',
    toolName: 'Write',
    toolInput: { file_path: '/project/notes.md', content: '# Notes\n' },
    toolResponse: { filePath: '/project/notes.md', success: true },
  },
  {
    id: 'read',
    label: 'Read',
    toolName: 'Read',
    toolInput: { file_path: '/project/package.json' },
    toolResponse: { file: { filePath: '/project/package.json', content: '{}' } },
  },
  {
    id: 'mcp',
    label: 'An MCP tool',
    toolName: 'mcp__github__create_issue',
    toolInput: { title: 'Fix the flaky test', body: 'It fails one run in ten.' },
    toolResponse: { content: [{ type: 'text', text: 'Created issue 42.' }] },
  },
];

const codexExamples: readonly ToolExample[] = claudeExamples.filter(
  (example) => example.id === 'bash',
);

export const toolExamplesFor: Record<Tool, readonly ToolExample[]> = {
  claude: claudeExamples,
  codex: codexExamples,
};

const parseObject = (text: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(cleanPayload(text));

    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/**
 * Puts an example tool call into a stdin payload. It keeps every other field of the payload as
 * written, so a payload pasted from a real session keeps its own ids. A blank `current` starts
 * from `fallback`. Text that isn't a JSON object gives `null`, so the reader's text is never
 * thrown away.
 */
export const applyToolExample = (
  current: string,
  fallback: string,
  example: ToolExample,
): string | null => {
  const payload = parseObject(current.trim() === '' ? fallback : current);
  if (!payload) return null;

  const next: Record<string, unknown> = {
    ...payload,
    tool_name: example.toolName,
    tool_input: example.toolInput,
  };
  if ('tool_response' in payload) next.tool_response = example.toolResponse;

  return JSON.stringify(next, null, 2);
};
