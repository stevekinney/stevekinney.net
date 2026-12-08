import { z } from 'zod';

import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import type { HookShapes } from './build-shapes';
import type { CheckResult, PayloadKind } from './check';
import { buildCheckVerdict } from './check-verdict';
import { exitCodes, factsFor, toolLabels, documentationCheckedOn } from './facts';
import type { Tool } from './facts';

/** What the page is showing right now. */
export type HookExplorerState = {
  tool: Tool;
  /** The event whose details are on screen. */
  event: string;
  filter: string;
  kind: PayloadKind;
  /** The text in the payload box. */
  draft: string;
  /** The line above the event, such as the note that Codex lacks an event. Empty when none. */
  status: string;
  checkerFailed: boolean;
  /** What "Check it" last found, or `null` when nothing has been checked since the payload changed. */
  result: CheckResult | null;
  /** The example tool calls the page offers for this event and payload, by id. Empty when none. */
  toolExampleIds: string[];
  /** Another event the pasted stdin payload says it is for, or `null`. */
  detectedEvent: string | null;
  /** The line under the sample, load, and own-payload buttons. */
  startMessage: string | null;
  /** The events the event list shows, after the filter. */
  listedEvents: string[];
};

/** What the tools need from the page: its state, and the actions a visitor has. */
export type HookExplorerPage = {
  shapes: HookShapes;
  state: () => HookExplorerState;
  /** Types into the filter box. */
  setFilter: (query: string) => void;
  /** Clicks an event in the list. */
  selectEvent: (name: string) => Promise<void>;
  /** Picks Claude Code or Codex in the toggle. */
  changeTool: (tool: Tool) => void;
  /** Picks stdin or stdout. */
  changeKind: (kind: PayloadKind) => void;
  /** Replaces the payload box's text, as typing would. */
  setDraft: (text: string) => void;
  /** Presses "Reset to the sample". */
  resetDraft: () => void;
  /** Presses a "Fill in a tool call" button. `false` when the page doesn't offer that example. */
  useToolExample: (id: string) => boolean;
  /** Presses "Switch to" an event a pasted payload names. `false` when it names none. */
  useDetectedEvent: () => Promise<boolean>;
  /** Presses "Check it". */
  check: () => Promise<void>;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const toolSchema = z.enum(['claude', 'codex']);

const kindDescription =
  '`input` is stdin, what the hook receives. `output` is stdout, what it prints.';

const eventsOf = (page: HookExplorerPage, tool: Tool): string[] =>
  page.shapes[tool].events.map((event) => event.name);

const checkAnswer = (state: HookExplorerState): object | null => {
  const { result } = state;
  if (!result) return null;

  const subject = `${state.kind === 'input' ? 'stdin' : 'stdout'} for ${state.event} in ${toolLabels[state.tool]}`;
  if (result.ok) return { ok: true, message: `Valid ${subject}.` };
  if (result.syntaxError) return { ok: false, syntaxError: result.syntaxError, issues: [] };

  return { ok: false, syntaxError: null, issues: result.issues };
};

const eventSummary = (page: HookExplorerPage, tool: Tool, name: string): object => {
  const fact = factsFor[tool][name];
  const other: Tool = tool === 'claude' ? 'codex' : 'claude';

  return {
    name,
    fires: fact?.fires ?? null,
    matcher: fact ? (fact.matcher ?? 'This event has no matcher.') : null,
    control: fact?.control ?? null,
    alsoIn: eventsOf(page, other).includes(name) ? toolLabels[other] : null,
  };
};

/** Everything the page shows that a visitor's actions change. */
const answer = (page: HookExplorerPage): object => {
  const state = page.state();

  return {
    target: { id: state.tool, label: toolLabels[state.tool] },
    event: eventSummary(page, state.tool, state.event),
    filter: state.filter,
    listedEvents: state.listedEvents,
    payloadKind: state.kind,
    payload: state.draft,
    status: state.status,
    check: checkAnswer(state),
    verdict: describeVerdict(
      buildCheckVerdict({ tool: state.tool, event: state.event, kind: state.kind }, state.result),
    ),
    toolExamples: state.toolExampleIds,
    detectedEvent: state.detectedEvent,
    message: state.startMessage,
    checkerFailed: state.checkerFailed,
  };
};

export const createWebMcpTools = (page: HookExplorerPage): ExperimentTool[] => [
  defineTool({
    name: 'get_explorer_state',
    title: 'Read the explorer',
    description:
      'Returns what the page shows: the answer to the last check in plain words with what to do next (`verdict`), the selected tool and event (when it fires, what its matcher matches, whether it can block), the event list after the filter, which payload is selected and the text in the payload box, the result of the last check (or null if the payload changed since), the exit-code notes for both tools, and the versions the facts were checked against. Use read_event for an event’s field lists and samples.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: () => ({
      ...answer(page),
      documentationCheckedOn,
      exitCodes,
    }),
  }),
  defineTool({
    name: 'read_event',
    title: 'Read an event’s shapes',
    description:
      'Returns one hook event’s stdin fields, stdout fields, the fields every event gets or can print, sample payloads, and how the Claude Code and Codex versions differ. Changes nothing on the page. Defaults to the tool and event the page is showing.',
    input: z.object({
      tool: toolSchema.optional().describe('`claude` or `codex`. Defaults to the selected tool.'),
      event: z
        .string()
        .min(1)
        .max(100)
        .optional()
        .describe(
          'An event name such as `PreToolUse`, case-sensitive. Defaults to the selected event.',
        ),
    }),
    readOnly: true,
    run: ({ tool, event }) => {
      const state = page.state();
      const which = tool ?? state.tool;
      const names = eventsOf(page, which);
      // Without an event, show the selected one, or PreToolUse where the tool lacks it.
      const fallback = names.includes(state.event)
        ? state.event
        : names.includes('PreToolUse')
          ? 'PreToolUse'
          : names[0];
      const chosen = event ?? fallback;
      const shape = page.shapes[which].events.find((candidate) => candidate.name === chosen);

      if (!shape) {
        return {
          ok: false,
          error: `${toolLabels[which]} has no ${chosen} event. Its events are: ${names.join(', ')}.`,
        };
      }

      const comparison = page.shapes.comparisons[shape.name];

      return {
        target: { id: which, label: toolLabels[which] },
        ...eventSummary(page, which, shape.name),
        stdinFields: shape.input,
        commonStdinFields: page.shapes[which].commonInput,
        stdoutFields: shape.output,
        commonStdoutFields: page.shapes[which].commonOutput,
        stdoutAcceptsAnything: shape.outputAny,
        stdoutRejectsUnknownKeys: shape.outputStrict,
        sampleStdin: shape.sampleInput,
        sampleStdout: shape.sampleOutput,
        onlyInClaudeCode: comparison?.onlyClaude ?? null,
        onlyInCodex: comparison?.onlyCodex ?? null,
      };
    },
  }),
  defineTool({
    name: 'set_target',
    title: 'Switch between Claude Code and Codex',
    description:
      'Picks which tool’s hooks the page shows. If the selected event does not exist there, the page falls back to PreToolUse and says so in `status`. The payload box shows that event’s draft. Returns the page’s state.',
    input: z.object({
      tool: toolSchema.describe('`claude` for Claude Code or `codex` for Codex.'),
    }),
    untrustedContent: true,
    run: async ({ tool }) => {
      if (page.state().tool !== tool) page.changeTool(tool);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'select_event',
    title: 'Select an event',
    description:
      'Selects a hook event in the selected tool, as clicking it in the list does. The payload box then shows that event’s draft. Returns the page’s state, including the event’s facts.',
    input: z.object({
      event: z
        .string()
        .min(1)
        .max(100)
        .describe(
          'An event name such as `Stop`, case-sensitive. Use set_target first to pick the tool.',
        ),
    }),
    untrustedContent: true,
    run: async ({ event }) => {
      const { tool } = page.state();
      const names = eventsOf(page, tool);

      if (!names.includes(event)) {
        return {
          ok: false,
          error: `${toolLabels[tool]} has no ${event} event. Its events are: ${names.join(', ')}.`,
        };
      }

      await page.selectEvent(event);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'filter_events',
    title: 'Filter the event list',
    description:
      'Types into the event filter, which matches event names and what they fire on, ignoring case. An empty string shows every event. The selected event does not change. Returns the page’s state, including `listedEvents`.',
    input: z.object({
      query: z
        .string()
        .max(200)
        .describe('Text to look for, such as `compact` or `Stop`. Empty clears the filter.'),
    }),
    untrustedContent: true,
    run: async ({ query }) => {
      page.setFilter(query);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_payload_kind',
    title: 'Choose stdin or stdout',
    description: `Chooses which payload the box holds and the check runs against. ${kindDescription} The box shows that kind's draft for the selected event. Returns the page's state.`,
    input: z.object({
      kind: z.enum(['input', 'output']).describe(kindDescription),
    }),
    untrustedContent: true,
    run: async ({ kind }) => {
      if (page.state().kind !== kind) page.changeKind(kind);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_payload',
    title: 'Edit the payload',
    description:
      'Replaces the text in the payload box, as typing would, and remembers it for this tool, event, and payload kind. Clears the last check result. It does not run the check; call check_payload for that. Returns the page’s state.',
    input: z.object({
      payload: z.string().max(200_000).describe('The whole payload text, normally JSON.'),
    }),
    untrustedContent: true,
    run: async ({ payload }) => {
      page.setDraft(payload);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'check_payload',
    title: 'Check the payload',
    description:
      'Checks the payload box against the selected event’s schema, as pressing “Check it” does. Pass `payload` to replace the box’s text first. Returns the page’s state, where `check` lists each problem with its path, or reports a JSON syntax error, or says the payload is valid.',
    input: z.object({
      payload: z
        .string()
        .max(200_000)
        .optional()
        .describe(
          'Optional. Text to put in the payload box before checking. Omit to check what is there.',
        ),
    }),
    untrustedContent: true,
    run: async ({ payload }) => {
      if (payload !== undefined) page.setDraft(payload);
      await page.check();
      await page.settled();

      // A result that is showing belongs to the current payload, so it outranks an earlier load failure.
      const after = page.state();

      if (after.checkerFailed && after.result === null) {
        return {
          ok: false,
          error: 'The checker could not load on this page. Reload the page and try again.',
        };
      }

      return answer(page);
    },
  }),
  defineTool({
    name: 'use_tool_example',
    title: 'Fill in a tool call',
    description:
      'Puts an example tool call into the stdin payload, as the “Fill in a tool call” buttons do. It replaces `tool_name` and `tool_input` (and `tool_response` where the payload has one) and keeps every other field. Only events with a `tool_input` offer it, and only for stdin; `toolExamples` in the page’s state lists the ids on offer. Returns the page’s state.',
    input: z.object({
      example: z
        .enum(['bash', 'edit', 'write', 'read', 'mcp'])
        .describe('`bash` for Claude Code or Codex; the others are for Claude Code only.'),
    }),
    untrustedContent: true,
    run: async ({ example }) => {
      const offered = page.state().toolExampleIds;

      if (!page.useToolExample(example)) {
        return {
          ok: false,
          error: offered.includes(example)
            ? 'The payload box holds text that isn’t a JSON object, so it was left alone. Fix the JSON or load the sample first.'
            : offered.length === 0
              ? 'This event has no tool call to fill in, or the payload box is showing stdout.'
              : `Not offered here. Use one of: ${offered.join(', ')}.`,
        };
      }
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'switch_to_detected_event',
    title: 'Switch to the pasted payload’s event',
    description:
      'When the stdin payload says it is for a different event (its `hook_event_name`), moves the payload to that event and selects it, as the “Switch to” link does. `detectedEvent` in the page’s state names the event. Returns the page’s state.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (!(await page.useDetectedEvent())) {
        return { ok: false, error: 'The payload names no other event this tool has.' };
      }
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'reset_payload',
    title: 'Reset to the sample',
    description:
      'Throws away the edit for the selected tool, event, and payload kind, and puts the sample back in the payload box, as “Load the sample” does. Clears the last check result. Returns the page’s state.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      page.resetDraft();
      await page.settled();

      return answer(page);
    },
  }),
];
