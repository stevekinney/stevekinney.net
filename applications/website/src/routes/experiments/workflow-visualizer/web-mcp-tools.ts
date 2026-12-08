import { z } from 'zod';

import type { SourceFile } from '$lib/experiments/dropped-files';
import { closeSentence } from '$lib/experiments/sentence';
import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { checksVerdict, summarizeChecks } from './checks-headline';
import { generateCodexWorkflow, listClaudeModels } from './codex-export';
import { codexSandboxModes, inheritedModelKey } from './codex-export-options';
import type { CodexExportOptions } from './codex-export-options';
import { maximumScriptBytes } from './workflow-model';
import type {
  AgentStep,
  ParseError,
  WorkflowCheck,
  WorkflowDiagram as Diagram,
} from './workflow-model';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type WorkflowVisualizerPage = {
  /** The sample workflow's source, for the "Load the sample" button. */
  sampleSource: string;
  /** The OpenAI model ids the converter suggests. */
  openAiModels: readonly string[];
  script: () => string;
  /** The last version of the script that parsed. */
  diagram: () => Diagram;
  parseError: () => ParseError | null;
  checks: () => readonly WorkflowCheck[];
  /** True while an edit hasn't been analyzed yet. */
  checking: () => boolean;
  selectedLine: () => number | null;
  loadMessage: () => string | null;
  loadError: () => string | null;
  /** The paths of the workflows the page is asking the visitor to pick from. */
  choices: () => string[];
  /** True when "Undo the last load" is showing. */
  canUndo: () => boolean;
  exportOptions: () => CodexExportOptions;
  /** Types a new script into the editor. */
  setScript: (text: string) => void;
  /** Reads dropped or chosen files, as the drop zone does. */
  loadFiles: (files: SourceFile[]) => Promise<void>;
  /** Picks one of `choices` by path. */
  choose: (path: string) => Promise<void>;
  /** The "Load the sample" button. */
  useSample: () => void;
  /** The "Start blank" button. */
  startBlank: () => void;
  /** The "Remove the code fence" button. Returns false when the script isn't one fenced block. */
  removeCodeFence: () => boolean;
  /** The "Undo the last load" button. */
  undoLoad: () => void;
  /** Selects a line of the script, as clicking a node or a check's "Show line" does. */
  reveal: (line: number) => void;
  setExportOptions: (options: CodexExportOptions) => void;
  /** Analyzes the script now instead of after the pause a visitor's typing gets. */
  catchUp: () => Promise<void>;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const lineCount = (script: string): number => script.split('\n').length;

const collectAgents = (value: unknown, found: AgentStep[] = []): AgentStep[] => {
  if (Array.isArray(value)) {
    for (const item of value) collectAgents(item, found);
  } else if (typeof value === 'object' && value !== null) {
    if ('kind' in value && value.kind === 'agent') found.push(value as AgentStep);
    for (const child of Object.values(value)) collectAgents(child, found);
  }

  return found;
};

const exportAnswer = (page: WorkflowVisualizerPage): object => {
  const script = page.script();
  const options = page.exportOptions();
  const models = listClaudeModels(script);
  let result: ReturnType<typeof generateCodexWorkflow>;

  try {
    result = generateCodexWorkflow(script, options);
  } catch (reason) {
    result = { ok: false, error: reason instanceof Error ? reason.message : String(reason) };
  }

  return {
    options,
    suggestedCodexModels: page.openAiModels,
    claudeModels: models.ok
      ? [
          ...models.models.map(({ name, calls }) => ({ name, calls })),
          ...(models.inherited.calls > 0
            ? [{ name: inheritedModelKey, calls: models.inherited.calls }]
            : []),
        ]
      : [],
    file: result.ok
      ? {
          ok: true,
          fileName: result.fileName,
          lines: lineCount(result.text),
          notes: result.notes,
        }
      : { ok: false, error: result.error },
  };
};

/** Everything the page shows about the script, except the diagram's steps and the generated file. */
const answer = (page: WorkflowVisualizerPage): object => {
  const diagram = page.diagram();
  const checks = page.checks();
  const parseError = page.parseError();

  return {
    upToDate: !page.checking(),
    parseError,
    diagramIsStale: parseError !== null,
    workflow: diagram.header,
    summary: diagram.summary,
    // The page's own words for the answer and what to do next, plus the counts behind them.
    verdict: {
      ...describeVerdict(checksVerdict(checks, page.checking(), diagram.steps.length > 0)),
      errors: summarizeChecks(checks).errors,
      warnings: summarizeChecks(checks).warnings,
    },
    checks,
    agents: collectAgents(diagram.steps).map((agent) => ({
      line: agent.line,
      title: agent.title,
      model: agent.model?.text ?? null,
      effort: agent.effort?.text ?? null,
      phase: agent.phase?.text ?? null,
    })),
    selectedLine: page.selectedLine(),
    load: {
      message: page.loadMessage(),
      error: page.loadError(),
      choices: page.choices(),
      canUndo: page.canUndo(),
    },
    export: exportAnswer(page),
  };
};

const afterChange = async (page: WorkflowVisualizerPage): Promise<object> => {
  await page.catchUp();
  await page.settled();

  return answer(page);
};

const fileName = (path: string): string => path.split('/').at(-1) ?? path;

export const createWebMcpTools = (page: WorkflowVisualizerPage): ExperimentTool[] => [
  defineTool({
    name: 'get_workflow',
    title: 'Read the workflow and its checks',
    description:
      'Returns the script in the editor and everything the page shows about it: the workflow name, the counts of agent call sites, fan-outs, and phases, the verdict (headline, tone, detail, and what to do next, in the page’s words) and every check with its line, the parse error if the script does not parse (the diagram then keeps the last version that did), a list of the agent calls, the load status, and the Codex export settings and notes. Use get_diagram for the full step tree and get_codex_script for the generated file.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: async () => {
      await page.catchUp();

      return { script: page.script(), ...answer(page) };
    },
  }),
  defineTool({
    name: 'get_diagram',
    title: 'Read the diagram',
    description:
      'Returns the diagram the page draws as a tree of steps in the order the script runs them: agents with their model, effort, and schema, phases, parallel branches, fan-outs, pipelines, branches, loops, helpers, and plain code, each with its line. When the script does not parse it is the last version that did.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: async () => {
      await page.catchUp();
      const diagram = page.diagram();

      return {
        stale: page.parseError() !== null,
        parseError: page.parseError(),
        workflow: diagram.header,
        summary: diagram.summary,
        steps: diagram.steps,
      };
    },
  }),
  defineTool({
    name: 'get_codex_script',
    title: 'Read the Codex script',
    description:
      'Returns the file the Codex converter generates for the current script and settings: its file name, the full text that the Download and Copy buttons would give you, and the notes about what works differently on Codex. If the script cannot be converted it returns the reason instead. The text is long because it includes the runtime.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: () => {
      const script = page.script();

      try {
        const result = generateCodexWorkflow(script, page.exportOptions());

        return result.ok
          ? { ok: true, fileName: result.fileName, text: result.text, notes: result.notes }
          : { ok: false, error: `Can’t convert this script: ${closeSentence(result.error)}` };
      } catch (reason) {
        return {
          ok: false,
          error: `Can’t convert this script: ${closeSentence(reason instanceof Error ? reason.message : String(reason))}`,
        };
      }
    },
  }),
  defineTool({
    name: 'set_script',
    title: 'Replace the script',
    description: `Replaces the script in the editor, as typing would, and returns the analysis the page then shows: counts, verdict, checks, agents, and the Codex export. A script that does not parse leaves the previous diagram on screen, marked out of date, and returns the parse error. Claude Code refuses a script over ${maximumScriptBytes / 1024} KB, which the checks report.`,
    input: z.object({
      script: z.string().describe('The whole workflow script, starting with export const meta.'),
    }),
    untrustedContent: true,
    run: async ({ script }) => {
      page.setScript(script);

      return afterChange(page);
    },
  }),
  defineTool({
    name: 'load_files',
    title: 'Load workflow files',
    description:
      'Loads workflow scripts given as text, in place of dropping or choosing files on the page. Only .js and .mjs files count, and a file under a workflows/ folder is preferred over other scripts. One script replaces the editor (and enables undo_load). Several scripts are not loaded: the result lists them in load.choices, and choose_file picks one. A script over 512 KB is refused. The text is read in the browser and is not uploaded.',
    input: z.object({
      files: z
        .array(
          z.object({
            path: z
              .string()
              .min(1)
              .describe(
                'The file’s path, such as .claude/workflows/review.js. Its extension must be .js or .mjs to count.',
              ),
            text: z.string().describe('The whole contents of the file.'),
          }),
        )
        .min(1)
        .max(200)
        .describe('The files a visitor would drop or choose.'),
    }),
    untrustedContent: true,
    run: async ({ files }) => {
      await page.loadFiles(
        files.map(({ path, text }) => ({ file: new File([text], fileName(path)), path })),
      );
      const result = await afterChange(page);
      const error = page.loadError();

      return error === null ? { ok: true, ...result } : { ok: false, error, ...result };
    },
  }),
  defineTool({
    name: 'choose_file',
    title: 'Pick one of the loaded workflows',
    description:
      'After load_files found several workflow scripts, loads the one at this path into the editor. Returns the analysis the page then shows.',
    input: z.object({
      path: z.string().min(1).describe('One of the paths in load.choices.'),
    }),
    untrustedContent: true,
    run: async ({ path }) => {
      const choices = page.choices();

      if (!choices.includes(path)) {
        return {
          ok: false,
          error:
            choices.length === 0
              ? 'There is nothing to pick from. Call load_files with several workflow scripts first.'
              : `"${path}" is not one of the choices. Pick one of: ${choices.join(', ')}.`,
        };
      }

      await page.choose(path);
      const result = await afterChange(page);
      const error = page.loadError();

      return error === null ? { ok: true, ...result } : { ok: false, error, ...result };
    },
  }),
  defineTool({
    name: 'load_sample',
    title: 'Load the sample workflow',
    description:
      'Replaces the editor with the sample workflow, as the "Load the sample" button does, and keeps the replaced script so undo_load can bring it back. Returns the analysis the page then shows.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      page.useSample();

      return afterChange(page);
    },
  }),
  defineTool({
    name: 'start_blank',
    title: 'Start a blank workflow',
    description:
      'Replaces the editor with a blank workflow that holds only the meta block Claude Code requires, as the "Start blank" button does, and keeps the replaced script so undo_load can bring it back. Returns the analysis the page then shows.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      page.startBlank();

      return afterChange(page);
    },
  }),
  defineTool({
    name: 'remove_code_fence',
    title: 'Remove a Markdown code fence',
    description:
      'When the whole script is wrapped in one Markdown code fence, as when it was copied from documentation or a chat, removes the fence, as the page’s "Remove the code fence" button does, and keeps the replaced script so undo_load can bring it back. Returns the analysis the page then shows, or an error when the script is not one fenced block.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (!page.removeCodeFence()) {
        return {
          ok: false,
          error:
            'The script is not wrapped in a single Markdown code fence, so there is nothing to remove.',
        };
      }

      return { ok: true, ...(await afterChange(page)) };
    },
  }),
  defineTool({
    name: 'undo_load',
    title: 'Undo the last load',
    description:
      'Brings back the script that the last load_files, choose_file, load_sample, start_blank, or remove_code_fence replaced, as "Undo the last load" does. Only available after one of those replaced a different script. Returns the analysis the page then shows.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (!page.canUndo()) {
        return {
          ok: false,
          error: 'There is no load to undo. It is available after a load replaced the script.',
        };
      }

      page.undoLoad();

      return { ok: true, ...(await afterChange(page)) };
    },
  }),
  defineTool({
    name: 'reveal_line',
    title: 'Show a line of the script',
    description:
      'Selects a line of the script in the editor, as clicking an agent in the diagram, a check’s "Show line", or a compatibility note’s line does, and returns that line’s text.',
    input: z.object({
      line: z.number().int().min(1).describe('A 1-based line number of the script.'),
    }),
    untrustedContent: true,
    run: async ({ line }) => {
      const lines = page.script().split('\n');

      if (line > lines.length) {
        return {
          ok: false,
          error: `The script has ${lines.length} lines. Choose a line from 1 to ${lines.length}.`,
        };
      }

      page.reveal(line);
      await page.settled();

      return { ok: true, selectedLine: page.selectedLine(), text: lines[line - 1] };
    },
  }),
  defineTool({
    name: 'set_export_options',
    title: 'Change the Codex export settings',
    description:
      'Changes the settings of the Codex converter and returns the analysis with the export it now generates. models maps each Claude model name the script uses (or "inherit" for agents that set none) to a Codex model id; an empty string means Codex’s default. Anything left out stays as it is.',
    input: z.object({
      models: z
        .record(z.string(), z.string().max(200))
        .optional()
        .describe(
          'Claude model name to Codex model id, such as { "sonnet": "gpt-6-luna" }. The names are listed in export.claudeModels. An empty id clears the mapping.',
        ),
      sandboxMode: z
        .enum(codexSandboxModes)
        .optional()
        .describe('What agents may change: read-only, workspace-write, or danger-full-access.'),
      networkAccessEnabled: z
        .boolean()
        .optional()
        .describe(
          'Whether agents’ commands may reach the network. Only applies in workspace-write.',
        ),
    }),
    untrustedContent: true,
    run: async ({ models, sandboxMode, networkAccessEnabled }) => {
      const current = page.exportOptions();

      if (models) {
        const known = listClaudeModels(page.script());
        const names = new Set(
          known.ok
            ? [
                ...known.models.map((use) => use.name),
                ...(known.inherited.calls > 0 ? [inheritedModelKey] : []),
              ]
            : [],
        );
        const unknown = Object.keys(models).filter((name) => !names.has(name));

        if (unknown.length > 0) {
          return {
            ok: false,
            error: `The script does not use ${unknown.join(', ')}. Models you can map: ${[...names].join(', ') || 'none, because the script has no agent() calls or does not convert'}.`,
          };
        }
      }

      if (
        networkAccessEnabled === true &&
        (sandboxMode ?? current.sandboxMode) !== 'workspace-write'
      ) {
        return {
          ok: false,
          error:
            'networkAccessEnabled only applies in the workspace-write sandbox. Set sandboxMode to workspace-write as well.',
        };
      }

      page.setExportOptions({
        models: { ...current.models, ...models },
        sandboxMode: sandboxMode ?? current.sandboxMode,
        networkAccessEnabled: networkAccessEnabled ?? current.networkAccessEnabled,
      });

      return { ok: true, ...(await afterChange(page)) };
    },
  }),
];
