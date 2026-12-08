import {
  claudeHookInputSchemas,
  claudeHookOutputSchema,
  claudeHookSpecificOutputSchemas,
  codexHookInputSchemas,
  codexHookOutputSchemas,
} from '@lostgradient/skillset/hooks';
import { z } from 'zod';

import { plainMissingValue } from '$lib/experiments/sentence';

import { ignoresCommandOutput } from './facts';
import type { Tool } from './facts';

/**
 * Checks a pasted payload against one event's schema. The page loads this
 * with `import()`, so the schemas never weigh on the first paint.
 */

export type PayloadKind = 'input' | 'output';

export type CheckIssue = {
  /** Where the problem is, such as `hookSpecificOutput.decision`, or empty for the whole payload. */
  path: string;
  message: string;
};

export type CheckResult =
  | { ok: true; notices?: string[] }
  | { ok: false; syntaxError: string | null; issues: CheckIssue[] };

/** `['tool_calls', 0, 'tool_name']` becomes `tool_calls[0].tool_name`. */
export const formatPath = (path: readonly PropertyKey[]): string =>
  path
    .map((part, index) =>
      typeof part === 'number' ? `[${part}]` : `${index === 0 ? '' : '.'}${String(part)}`,
    )
    .join('');

const lookup = (schemas: Record<string, z.ZodType>, event: string): z.ZodType => {
  const schema = schemas[event];
  if (!schema) throw new Error(`Unknown event ${event}.`);

  return schema;
};

/**
 * A Claude Code event's stdout: the shared fields plus only this event's
 * `hookSpecificOutput`, since its `hookEventName` has to name the event that ran.
 */
const claudeOutputFor = (event: string): z.ZodType => {
  const variant = (claudeHookSpecificOutputSchemas as Record<string, z.ZodType | undefined>)[event];

  return claudeHookOutputSchema.extend({
    hookSpecificOutput: variant
      ? variant.optional()
      : z.undefined({ error: `${event} has no hookSpecificOutput, so leave it out.` }).optional(),
  });
};

/** The schema a payload is checked against. */
export const schemaFor = (tool: Tool, event: string, kind: PayloadKind): z.ZodType => {
  if (tool === 'claude') {
    const input = lookup(claudeHookInputSchemas, event);

    return kind === 'input' ? input : claudeOutputFor(event);
  }

  return lookup(kind === 'input' ? codexHookInputSchemas : codexHookOutputSchemas, event);
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const claudeBehavior = (event: string, payload: unknown): CheckResult => {
  const output = record(payload);
  const notices: string[] = [];

  if (event === 'WorktreeCreate') {
    notices.push(
      'A command hook needs to print the worktree path as plain text. HTTP hooks use hookSpecificOutput.worktreePath.',
    );
  }
  if (
    ['ConfigChange', 'MessageDisplay'].includes(event) &&
    ('systemMessage' in output || 'continue' in output)
  ) {
    notices.push('Claude Code discards systemMessage and continue for this event.');
  }
  if (
    ['CwdChanged', 'DirectoryAdded', 'FileChanged', 'TaskCreated'].includes(event) &&
    'continue' in output
  ) {
    notices.push('Claude Code ignores continue for this event.');
  }

  return notices.length ? { ok: true, notices } : { ok: true };
};

const codexBehavior = (event: string, payload: unknown): CheckResult => {
  const output = record(payload);
  const specific = record(output.hookSpecificOutput);
  const issues: CheckIssue[] = [];
  const notices: string[] = [];
  const fail = (path: string, message: string): void => {
    issues.push({ path, message });
  };

  if (output.decision === 'block' && (typeof output.reason !== 'string' || !output.reason.trim())) {
    fail('reason', 'A block needs a reason.');
  }
  if (event === 'PreToolUse') {
    if (output.decision === 'approve')
      fail('decision', 'Codex does not support the legacy approve decision.');
    if (specific.permissionDecision === 'ask') {
      fail('hookSpecificOutput.permissionDecision', 'Codex does not support ask for this event.');
    }
    const updatedInput = specific.updatedInput;
    if (specific.permissionDecision === 'allow') {
      if (!updatedInput || typeof updatedInput !== 'object' || Array.isArray(updatedInput)) {
        fail(
          'hookSpecificOutput.updatedInput',
          'Allow needs an object containing the replacement input.',
        );
      }
    } else if ('updatedInput' in specific) {
      fail(
        'hookSpecificOutput.updatedInput',
        'Return updatedInput only with permissionDecision set to allow.',
      );
    }
  }
  if (['PreToolUse', 'PermissionRequest'].includes(event)) {
    for (const key of ['continue', 'stopReason', 'suppressOutput']) {
      if (key in output) fail(key, `Codex does not support ${key} for ${event}.`);
    }
  }
  if (event === 'PermissionRequest') {
    const decision = record(specific.decision);
    for (const key of ['updatedInput', 'updatedPermissions', 'interrupt']) {
      if (key in decision) fail(`hookSpecificOutput.decision.${key}`, 'Codex reserves this field.');
    }
  }
  if (event === 'PostToolUse' && 'updatedMCPToolOutput' in specific) {
    fail(
      'hookSpecificOutput.updatedMCPToolOutput',
      'Codex does not support replacing an MCP tool result through this field.',
    );
  }
  if (event === 'PostToolUse' && 'suppressOutput' in output) {
    fail('suppressOutput', 'Codex does not support suppressOutput for PostToolUse.');
  } else if ('suppressOutput' in output) {
    notices.push('Codex parses suppressOutput but currently ignores it.');
  }
  if (event === 'SubagentStart' && output.continue === false) {
    notices.push('Codex still starts the subagent when continue is false.');
  }

  if (issues.length > 0) return { ok: false, syntaxError: null, issues };
  return notices.length ? { ok: true, notices } : { ok: true };
};

export const checkPayload = (
  tool: Tool,
  event: string,
  kind: PayloadKind,
  text: string,
): CheckResult => {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      syntaxError: error instanceof Error ? error.message : 'This isn’t valid JSON.',
      issues: [],
    };
  }

  const result = schemaFor(tool, event, kind).safeParse(payload);
  if (kind === 'output' && ignoresCommandOutput(tool, event)) {
    return {
      ok: true,
      notices: ['The harness ignores command stdout for decisions on this event.'],
    };
  }
  if (result.success) {
    if (kind === 'input') return { ok: true };

    return tool === 'codex' ? codexBehavior(event, payload) : claudeBehavior(event, payload);
  }

  return {
    ok: false,
    syntaxError: null,
    issues: result.error.issues.map((issue) => ({
      path: formatPath(issue.path),
      message: plainMissingValue(issue.message),
    })),
  };
};
