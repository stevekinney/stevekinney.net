import { z } from 'zod';

import type { FieldIssue } from '$lib/experiments/editor-fields/field-issue';
import { accessIssues, accessPresets } from '$lib/experiments/tool-rules/tool-rules';
import type { ToolAccess } from '$lib/experiments/tool-rules/tool-rules';
import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool } from '$lib/experiments/web-mcp/tools';

import { draftIssues, emptyToolsIssue, ownChecks } from './checks';
import {
  asSkillsTable,
  disableRule,
  setBundledOff,
  setInstructionsOff,
  withRules,
} from './codex-skills';
import {
  fileExtension,
  installFolders,
  isBlankAgent,
  keptAsIs,
  notWrittenFor,
  readValue,
  targetLabels,
  writeValue,
} from './document';
import type { AgentDocument, FieldPath, Target } from './document';
import { fieldDefinitions } from './fields';
import type { FieldDefinition, OptionsKey } from './fields';
import { agentVerdict, orderIssues } from './verdict-headline';
import { parseStructured } from './workbench';
import type { AgentReport } from './workbench';

/** What the tools need from the page: its state, and the actions a visitor has. */
export type AgentEditorPage = {
  /** The choice lists the server reads from skillset's schemas. */
  options: Record<OptionsKey, readonly string[]>;
  codexModels: readonly string[];
  document: () => AgentDocument;
  target: () => Target;
  /** The tool access the Tools group shows, which Codex ignores. */
  toolAccess: () => ToolAccess;
  /** What is typed into each YAML or TOML field that doesn't parse yet. */
  draftErrors: () => Record<FieldPath, string>;
  /** The exported file and its checks, built from the document as it is right now. */
  report: () => AgentReport;
  /** What the "Load an agent" section shows. */
  loadStatus: () => {
    message: string | null;
    error: string | null;
    choices: string[];
    loading: boolean;
  };
  /** Whether Undo and Redo have a step to go to. */
  history: () => { canUndo: boolean; canRedo: boolean };
  /** Steps back one change, as the Undo button does. False when there is nothing to undo. */
  undo: () => boolean;
  /** Steps forward one change, as the Redo button does. False when there is nothing to redo. */
  redo: () => boolean;
  /** Resolves true once the checks and the file reader have loaded, false if they failed to. */
  ready: () => Promise<boolean>;
  /** Replaces the document, as typing in a field does. */
  edit: (next: AgentDocument) => void;
  changeTarget: (target: Target) => void;
  /** Applies the tool access, as the Tools group does. */
  setToolAccess: (access: ToolAccess) => void;
  /** Types text into a YAML or TOML field. */
  setStructured: (field: FieldDefinition, text: string) => void;
  startBlank: () => void;
  useSample: () => void;
  /** Reads files as dropping or choosing them does. */
  loadFiles: (files: { path: string; text: string }[]) => Promise<void>;
  /** Loads one of the files listed after several arrived together. */
  choose: (path: string) => Promise<void>;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const notReady = {
  ok: false,
  error: 'The checks failed to load on this page. Reload the page and try again.',
} as const;

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** JSON can hold it: no dates, no null-prototype tables. */
const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value)) as Value;

const issuesByField = (page: AgentEditorPage): Record<FieldPath, FieldIssue[]> => {
  const target = page.target();
  const report = page.report();
  const found: Record<FieldPath, FieldIssue[]> = {};
  const add = (field: FieldPath, issue: FieldIssue): void => {
    (found[field] ??= []).push(issue);
  };

  for (const { field, ...issue } of draftIssues(page.draftErrors())) add(field, issue);
  if (report.target === target) {
    for (const [field, issues] of Object.entries(report.fieldIssues)) {
      for (const issue of issues) add(field, issue);
    }
  }
  for (const { field, severity, message } of ownChecks(page.document(), target, {
    codexModels: page.codexModels,
  })) {
    add(field, { severity, message });
  }

  const issue = target === 'claude' ? emptyToolsIssue(page.toolAccess()) : null;
  if (issue) add(issue.field, issue);

  return found;
};

/** What the page shows after any change: the verdict, the exported file, and the notes under it. */
const answer = (page: AgentEditorPage): Record<string, unknown> => {
  const target = page.target();
  const document = page.document();
  const report = page.report();
  const access = page.toolAccess();
  const status = page.loadStatus();
  const emptyTools = target === 'claude' ? emptyToolsIssue(access) : null;
  const unparsed = draftIssues(page.draftErrors());
  const blank = isBlankAgent(document);
  const issues = [
    ...unparsed,
    ...(blank ? [] : report.issues),
    ...(emptyTools ? [emptyTools] : []),
  ];

  return {
    ok: true,
    target,
    targetLabel: targetLabels[target],
    // The panel's own words, then the counts and the issues behind them, errors first.
    verdict: {
      ...describeVerdict(
        agentVerdict(target, issues, {
          notWritten: notWrittenFor(document, target),
          fileName: report.fileName,
          blank,
          unparsed: unparsed.length,
        }),
      ),
      errors: issues.filter((issue) => issue.severity === 'error').length,
      warnings: issues.filter((issue) => issue.severity === 'warning').length,
      issues: orderIssues(issues),
    },
    history: page.history(),
    fieldIssues: issuesByField(page),
    file: {
      name: report.fileName,
      saveAs: `${installFolders[target]}${report.fileName}`,
      text: report.text,
    },
    notWrittenForThisTool: notWrittenFor(document, target),
    keptAsIs: keptAsIs(document, target),
    claudeToolAccess: { ...access, issues: accessIssues(access) },
    load: {
      message: status.message,
      error: status.error,
      chooseOneOf: status.choices,
    },
  };
};

const withDocument = (page: AgentEditorPage): Record<string, unknown> => {
  const { fileName, name, description, model, body, claude, codex, derived } = page.document();

  return {
    ...answer(page),
    document: plain({ fileName, name, description, model, body, claude, codex, derived }),
  };
};

/** The page's own rule for a number box: digits become a number, anything else stays text. */
const numberOrText = (input: string): unknown =>
  input.trim() === '' ? undefined : /^-?\d+(\.\d+)?$/.test(input.trim()) ? Number(input) : input;

const settingKeys = [...new Set(fieldDefinitions.map((field) => field.key))] as [
  string,
  ...string[],
];

const settingValue = z.union([
  z.string().max(200_000),
  z.number().min(-1e9).max(1e9),
  z.boolean(),
  z.array(z.string().max(2_000)).max(500),
  z.null(),
]);

type SettingValue = z.output<typeof settingValue>;

/** Turns a value an agent sent into what the field's own control would have written. */
const fieldValue = (
  page: AgentEditorPage,
  definition: FieldDefinition,
  value: SettingValue,
): { ok: true; value: unknown } | { ok: false; error: string } => {
  const label = `${definition.target}.${definition.key} (${definition.kind})`;
  const cleared = value === null || value === '' || (Array.isArray(value) && value.length === 0);

  switch (definition.kind) {
    case 'text':
    case 'textarea':
      if (cleared) return { ok: true, value: undefined };
      return typeof value === 'string'
        ? { ok: true, value }
        : fail(`${label} takes a string, or null to remove it.`);
    case 'select': {
      if (cleared) return { ok: true, value: undefined };
      const choices = definition.options ? page.options[definition.options] : [];

      return typeof value === 'string' && choices.includes(value)
        ? { ok: true, value }
        : fail(`${label} takes one of ${choices.join(', ')}, or null to remove it.`);
    }
    case 'boolean':
      if (value === null || value === '') return { ok: true, value: undefined };
      return typeof value === 'boolean'
        ? { ok: true, value }
        : fail(`${label} takes true, false, or null to leave it unset.`);
    case 'integer':
    case 'effort':
      if (cleared) return { ok: true, value: undefined };
      if (typeof value === 'number') return { ok: true, value };
      return typeof value === 'string'
        ? { ok: true, value: numberOrText(value) }
        : fail(`${label} takes a number or a string, or null to remove it.`);
    case 'list':
      if (cleared) return { ok: true, value: undefined };
      return Array.isArray(value)
        ? { ok: true, value }
        : fail(`${label} takes an array of strings, or null to remove it.`);
    case 'structured':
      return fail(`${label} takes YAML or TOML text; this is handled before it gets here.`);
    case 'skills':
      return fail('Codex skill rules are set with set_codex_skills, not set_field.');
  }
};

const findField = (target: Target, key: string): FieldDefinition | undefined =>
  fieldDefinitions.find((definition) => definition.target === target && definition.key === key);

const presetIds = accessPresets.map((preset) => preset.id) as [string, ...string[]];

export const createWebMcpTools = (page: AgentEditorPage): ExperimentTool[] => [
  defineTool({
    name: 'get_agent',
    title: 'Read the agent being edited',
    description:
      'Returns everything the page shows: the agent document (name, file name, description, model, system prompt or developer instructions, and every Claude Code and Codex setting), the chosen tool, the verdict (its headline, tone, detail, and next steps, in the page’s own words, with every error and warning, errors first), the issues under each field, the exported file text and name, which settings the export leaves out or keeps as-is, the Claude Code tool access, and the status of the last file load.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: async () => ((await page.ready()) ? withDocument(page) : notReady),
  }),
  defineTool({
    name: 'list_fields',
    title: 'List the settings of a tool',
    description:
      'Lists every setting the editor has for Claude Code or Codex, with its key, label, kind (text, textarea, list, select, boolean, integer, effort, structured, skills), the allowed choices for a select, what it does, whether Codex ignores it, and its current value. Use the keys with set_field. The name, description, model, and system prompt are set with set_basics, Claude Code tool access with set_tool_access, and Codex skill rules with set_codex_skills.',
    input: z.object({
      target: z
        .enum(['claude', 'codex'])
        .optional()
        .describe('Which tool’s settings to list. Defaults to the tool the page is exporting for.'),
    }),
    readOnly: true,
    untrustedContent: true,
    run: ({ target }) => {
      const chosen = target ?? page.target();
      const document = page.document();

      return {
        ok: true,
        target: chosen,
        fields: fieldDefinitions
          .filter((definition) => definition.target === chosen)
          .map((definition) => ({
            key: definition.key,
            label: definition.label,
            kind: definition.kind,
            format: definition.format,
            choices: definition.options ? page.options[definition.options] : undefined,
            hint: definition.hint,
            ignoredByCodex: definition.noEffect ?? false,
            value: plain(readValue(document, chosen, definition.key) ?? null),
          })),
      };
    },
  }),
  defineTool({
    name: 'set_basics',
    title: 'Set the name, description, model, or prompt',
    description:
      'Sets any of the fields shared by both tools: name, file name, description, model, and the body (the system prompt for Claude Code, the developer instructions for Codex). A field left out keeps its value. Returns the verdict, the issues under each field, and the exported file.',
    input: z.object({
      name: z
        .string()
        .max(500)
        .optional()
        .describe('The agent’s name: lowercase letters, digits, and single hyphens.'),
      fileName: z
        .string()
        .max(500)
        .optional()
        .describe('The file name without its extension. An empty string makes it follow the name.'),
      description: z
        .string()
        .max(20_000)
        .optional()
        .describe('What the agent does and when to use it, as plain text.'),
      model: z
        .string()
        .max(500)
        .optional()
        .describe(
          'A model alias or ID, such as sonnet, or a Codex model ID. An empty string removes it.',
        ),
      body: z
        .string()
        .max(200_000)
        .optional()
        .describe('The system prompt or developer instructions, as Markdown text.'),
    }),
    untrustedContent: true,
    run: async (input) => {
      if (!(await page.ready())) return notReady;
      if (Object.values(input).every((value) => value === undefined)) {
        return fail('Send at least one of name, fileName, description, model, or body.');
      }

      const current = page.document();

      page.edit({
        ...current,
        name: input.name ?? current.name,
        fileName:
          input.fileName === undefined
            ? current.fileName
            : input.fileName === ''
              ? null
              : input.fileName,
        description: input.description ?? current.description,
        model: input.model ?? current.model,
        body: input.body ?? current.body,
      });
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_field',
    title: 'Set one setting',
    description:
      'Sets or clears one Claude Code or Codex setting by its key, as typing in its field does. Use list_fields for the keys and kinds. Text, number, and effort settings take a string or number, a select takes one of its choices, a boolean takes true or false, a list takes an array of strings, and a YAML or TOML block (mcpServers, hooks, mcp_servers, tools) takes its text. Send null to remove the setting. Returns the verdict, the issues under each field, and the exported file.',
    input: z.object({
      key: z
        .enum(settingKeys)
        .describe('The setting’s key, such as permissionMode, maxTurns, or experimental.cacheTtl.'),
      value: settingValue.describe(
        'The new value, matching the setting’s kind. null or an empty string removes the setting.',
      ),
      target: z
        .enum(['claude', 'codex'])
        .optional()
        .describe(
          'Which tool the setting belongs to. Defaults to the tool the page is exporting for.',
        ),
    }),
    untrustedContent: true,
    run: async ({ key, value, target }) => {
      if (!(await page.ready())) return notReady;

      const chosen = target ?? page.target();
      const definition = findField(chosen, key);

      if (!definition) {
        const known = fieldDefinitions
          .filter((field) => field.target === chosen)
          .map((field) => field.key);
        const hint =
          key === 'tools' && chosen === 'claude'
            ? ' Claude Code tool access is set with set_tool_access.'
            : '';

        return fail(
          `${targetLabels[chosen]} has no setting "${key}". Known keys: ${known.join(', ')}.${hint}`,
        );
      }

      if (definition.kind === 'structured') {
        const text = value === null ? '' : typeof value === 'string' ? value : null;
        if (text === null) {
          return fail(
            `${key} takes ${definition.format?.toUpperCase()} text as a string, or null to remove it.`,
          );
        }

        const parsed = parseStructured(definition, text);
        if (!parsed.ok) return fail(`${parsed.message} Nothing was changed.`);

        page.setStructured(definition, text);
      } else {
        const next = fieldValue(page, definition, value);
        if (!next.ok) return next;

        page.edit(writeValue(page.document(), chosen, key, next.value));
      }
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_tool_access',
    title: 'Set the Claude Code tools',
    description:
      'Sets which tools a Claude Code agent can use, as the Tools group does. Pick a preset, or give a mode with tool lists. In "only" mode the allowed list is the only set of tools the agent gets; in "inherit" mode it gets every tool the session has minus the blocked ones. Codex files can’t limit tools, so this changes the Claude Code export only. Returns the verdict, the tool access with its issues, and the exported file.',
    input: z.object({
      preset: z
        .enum(presetIds)
        .optional()
        .describe(
          'A preset: read-only (Read, Grep, Glob), read-and-edit, no-shell (everything but Bash, PowerShell, Monitor), or everything. Don’t combine with the other fields.',
        ),
      mode: z
        .enum(['inherit', 'only'])
        .optional()
        .describe('"only" limits the agent to the allowed list. "inherit" gives it every tool.'),
      allowed: z
        .array(z.string().min(1).max(200))
        .max(200)
        .optional()
        .describe(
          'Tool names or rules the agent may use, such as Read, Edit, or mcp__server__tool. Only for mode "only"; omit to keep the current list.',
        ),
      blocked: z
        .array(z.string().min(1).max(200))
        .max(200)
        .optional()
        .describe(
          'Tool names or rules to remove, written to disallowedTools. Omit to keep the current list.',
        ),
    }),
    untrustedContent: true,
    run: async ({ preset, mode, allowed, blocked }) => {
      if (!(await page.ready())) return notReady;

      const current = page.toolAccess();
      let next: ToolAccess;

      if (preset !== undefined) {
        if (mode !== undefined || allowed !== undefined || blocked !== undefined) {
          return fail('Send either a preset or mode with tool lists, not both.');
        }

        const found = accessPresets.find((candidate) => candidate.id === preset);
        if (!found) return fail(`Unknown preset "${preset}".`);
        next = {
          mode: found.access.mode,
          allowed: [...found.access.allowed],
          blocked: [...found.access.blocked],
        };
      } else {
        if (mode === undefined && allowed === undefined && blocked === undefined) {
          return fail('Send a preset, or at least one of mode, allowed, or blocked.');
        }

        const chosenMode = mode ?? (allowed === undefined ? current.mode : 'only');
        if (chosenMode === 'inherit' && allowed !== undefined && allowed.length > 0) {
          return fail(
            'An allowed list needs mode "only". Use mode "inherit" with blocked instead.',
          );
        }

        next = {
          mode: chosenMode,
          allowed: chosenMode === 'only' ? (allowed ?? current.allowed) : [],
          blocked: blocked ?? current.blocked,
        };
      }

      page.setToolAccess(next);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_codex_skills',
    title: 'Set the Codex skills turned off',
    description:
      'Sets the Codex [skills] table as the Skills editor does: the rules that turn individual skills off, whether the bundled skills are off, and whether skill instructions are left out. Rules replace the whole list. Codex applies only these restrictive entries from an agent file. Returns the verdict, the issues under each field, and the exported file.',
    input: z.object({
      rules: z
        .array(
          z.object({
            match: z
              .enum(['name', 'path'])
              .describe('Whether the rule names the skill by its name or by its path.'),
            target: z
              .string()
              .min(1)
              .max(500)
              .describe(
                'The skill’s name, such as deploy, or its path, such as .agents/skills/deploy.',
              ),
          }),
        )
        .max(100)
        .optional()
        .describe(
          'Each rule writes enabled = false for one skill. Replaces every existing rule; an empty array removes them. Omit to keep the current rules.',
        ),
      bundledOff: z
        .boolean()
        .optional()
        .describe('true writes bundled.enabled = false, which turns off the bundled skills.'),
      instructionsOff: z
        .boolean()
        .optional()
        .describe('true writes include_instructions = false, which leaves out skill instructions.'),
    }),
    untrustedContent: true,
    run: async ({ rules, bundledOff, instructionsOff }) => {
      if (!(await page.ready())) return notReady;
      if (rules === undefined && bundledOff === undefined && instructionsOff === undefined) {
        return fail('Send at least one of rules, bundledOff, or instructionsOff.');
      }

      let skills = asSkillsTable(readValue(page.document(), 'codex', 'skills'));

      if (rules !== undefined) {
        skills =
          withRules(
            skills,
            rules.map((rule) => disableRule(rule.match, rule.target)),
          ) ?? {};
      }
      if (bundledOff !== undefined) skills = setBundledOff(skills, bundledOff) ?? {};
      if (instructionsOff !== undefined) skills = setInstructionsOff(skills, instructionsOff) ?? {};

      page.edit(writeValue(page.document(), 'codex', 'skills', skills));
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'set_target',
    title: 'Choose Claude Code or Codex',
    description:
      'Chooses which tool the agent is exported for. Every setting for both tools is kept, and a Claude Code effort level is copied to Codex as the reasoning effort when Codex has none. Returns the verdict, the issues under each field, and the exported file for the chosen tool.',
    input: z.object({
      target: z
        .enum(['claude', 'codex'])
        .describe('claude exports a Markdown file; codex exports a TOML file.'),
    }),
    untrustedContent: true,
    run: async ({ target }) => {
      if (!(await page.ready())) return notReady;

      page.changeTarget(target);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'load_agent_files',
    title: 'Load an agent file',
    description:
      'Loads agent files given as text, in place of dropping or choosing them on the page. A .md file loads as a Claude Code agent and a .toml file as a Codex agent, switching the tool to match. One file replaces the document. Several files are listed for choosing with choose_agent_file. A file that doesn’t parse changes nothing and the error is in load.error. Returns the verdict, the issues under each field, the exported file, and the load status. The text is read in the browser and is not uploaded.',
    input: z.object({
      files: z
        .array(
          z.object({
            path: z
              .string()
              .min(1)
              .max(500)
              .describe(
                'The file’s path or name, ending in .md or .toml, such as .claude/agents/test-writer.md.',
              ),
            text: z.string().max(1_000_000).describe('The file’s full contents.'),
          }),
        )
        .min(1)
        .max(20)
        .describe('The files to load. Files that don’t end in .md or .toml are ignored.'),
    }),
    untrustedContent: true,
    run: async ({ files }) => {
      if (!(await page.ready())) return notReady;
      if (page.loadStatus().loading) return fail('A file is still loading. Try again in a moment.');

      await page.loadFiles(files);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'choose_agent_file',
    title: 'Pick one of several loaded files',
    description:
      'After load_agent_files was given several agent files, loads the one at the given path, as clicking its name under "Which agent?" does. The paths on offer are in load.chooseOneOf. Returns the verdict, the issues under each field, and the exported file.',
    input: z.object({
      path: z.string().min(1).max(500).describe('One of the paths listed in load.chooseOneOf.'),
    }),
    untrustedContent: true,
    run: async ({ path }) => {
      if (!(await page.ready())) return notReady;

      const { choices } = page.loadStatus();
      if (!choices.includes(path)) {
        return fail(
          choices.length === 0
            ? 'No files are waiting to be chosen. Send several files to load_agent_files first.'
            : `"${path}" isn’t one of the files on offer: ${choices.join(', ')}.`,
        );
      }

      await page.choose(path);
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'undo',
    title: 'Undo the last change',
    description:
      'Steps back one change to the agent, as the Undo button does. Edits to one field made close together count as one change. Loading a sample, a blank agent, or a file, and switching tools, are each a change of their own. Returns the verdict and the exported file, and history says whether more can be undone or redone.',
    input: z.object({}),
    run: async () => {
      if (!(await page.ready())) return notReady;
      if (!page.undo()) return fail('There is nothing to undo.');
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'redo',
    title: 'Redo the change that was undone',
    description:
      'Steps forward one change after an undo, as the Redo button does. Any new edit clears what redo would bring back. Returns the verdict and the exported file.',
    input: z.object({}),
    run: async () => {
      if (!(await page.ready())) return notReady;
      if (!page.redo()) return fail('There is nothing to redo.');
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'start_blank',
    title: 'Start a blank agent',
    description:
      'Replaces the document with an empty agent, as the Start blank button does, replacing every setting for both tools. Undo brings it back. Returns the verdict (which flags what is missing) and the exported file.',
    input: z.object({}),
    run: async () => {
      if (!(await page.ready())) return notReady;

      page.startBlank();
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'use_sample',
    title: 'Load the sample reviewer',
    description:
      'Replaces the document with the sample read-only code reviewer, as the Load the sample button does, replacing every change. Undo brings the earlier document back. Returns the verdict and the exported file.',
    input: z.object({}),
    run: async () => {
      if (!(await page.ready())) return notReady;

      page.useSample();
      await page.settled();

      return answer(page);
    },
  }),
  defineTool({
    name: 'get_export',
    title: 'Get the exported file',
    description:
      'Returns the file the Download and Copy buttons would produce for the chosen tool, built from the document as it is right now: the file name, its media type, the full text, and the number of errors in it. Changes nothing on the page.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: async () => {
      if (!(await page.ready())) return notReady;

      const target = page.target();
      const report = page.report();

      return {
        ok: true,
        target,
        fileName: report.fileName,
        extension: fileExtension[target],
        mediaType: target === 'claude' ? 'text/markdown' : 'application/toml',
        saveAs: `${installFolders[target]}${report.fileName}`,
        errors:
          report.issues.filter((issue) => issue.severity === 'error').length +
          draftIssues(page.draftErrors()).length,
        text: report.text,
      };
    },
  }),
];
