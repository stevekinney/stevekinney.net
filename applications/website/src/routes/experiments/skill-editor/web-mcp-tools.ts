import { z } from 'zod';

import type { FieldIssue } from '$lib/experiments/editor-fields/field-issue';
import { ruleIssues } from '$lib/experiments/tool-rules/tool-rules';
import { describeVerdict } from '$lib/experiments/verdict';
import { defineTool } from '$lib/experiments/web-mcp/tools';
import type { ExperimentTool, InvalidInput } from '$lib/experiments/web-mcp/tools';

import { checkFields } from './skill-checks';
import {
  MAXIMUM_FILE_SIZE,
  draftKeys,
  effectiveDirectory,
  isBlankSkill,
  notWrittenFor,
  targetNames,
  skillVerdict,
  unknownKeys,
} from './skill-document';
import type { DraftKey, SkillDocument, SkillOptions, SkillResults, Target } from './skill-document';
import {
  addDependency,
  dependencyKeys,
  fields,
  groupOrder,
  groups,
  fieldsFor,
  readBoolean,
  readDependencies,
  readList,
  readText,
  rawValue,
  removeDependency,
  setDependency,
  writeField,
} from './skill-fields';
import type { FieldDefinition } from './skill-fields';

/** `SKILL.md` over this many lines gets the page's "move detail into reference files" note. */
const RECOMMENDED_LINES = 500;

/** What the tools need from the page: its state, and the actions a visitor has. */
export type SkillEditorPage = {
  /** The values the select fields offer. */
  options: SkillOptions;
  skill: () => SkillDocument;
  target: () => Target;
  /** The parse errors of the structured YAML fields, which the page shows under them. */
  draftErrors: () => Partial<Record<DraftKey, string>>;
  /** The drop zone's state: a file read in progress, and what the last load said. */
  load: () => { busy: boolean; status: string | null; error: string | null; notes: string[] };
  /** Replaces the document, as an edit to a field does. */
  update: (next: SkillDocument) => void;
  /** Stores a structured field's YAML text, waiting for the parser to load. */
  updateDraft: (key: DraftKey, text: string) => Promise<void>;
  setTarget: (target: Target) => void;
  /** "Load the sample". */
  loadSample: () => void;
  /** "Start blank". */
  startBlank: () => void;
  /** Reads files as a drop does, and shows what loading them did. */
  loadFiles: (files: { path: string; text: string }[]) => Promise<void>;
  /** Reads pasted text as the page's paste box does: cleans it up, then loads it like a file. */
  loadPasted: (text: string) => Promise<boolean>;
  /** Whether Undo and Redo have a step to take. */
  history: () => { canUndo: boolean; canRedo: boolean };
  /** "Undo". Returns whether there was a step to undo. */
  undo: () => boolean;
  /** "Redo". Returns whether there was a step to redo. */
  redo: () => boolean;
  /** The verdict and the export for the current skill and target, once the checker has loaded. */
  analyze: () => Promise<SkillResults>;
  /** Resolves once the page shows the latest state. */
  settled: () => Promise<void>;
};

const fail = (error: string): InvalidInput => ({ ok: false, error });

/** The most characters any one text value may have: the page's own limit for a file it will read. */
const MAXIMUM_TEXT = MAXIMUM_FILE_SIZE;
/** The most items a list field takes. */
const MAXIMUM_ITEMS = 500;

/** `disallowed-tools` can't remove this tool, which the page's checkbox shows disabled. */
const LOCKED_TOOLS: Readonly<Record<string, string>> = {
  EndConversation:
    '`disallowed-tools` can’t remove `EndConversation` while any other tool remains.',
};

/** The role a Claude Code tool field's rule editor gives its rules, or null for a plain field. */
const ruleContext = (field: FieldDefinition, target: Target): 'remove' | 'pre-approve' | null =>
  target === 'claude' && field.kind === 'tools'
    ? field.toolRole === 'remove'
      ? 'remove'
      : 'pre-approve'
    : null;

const uniqueIssues = (issues: FieldIssue[]): FieldIssue[] =>
  issues.filter(
    (issue, index) =>
      issues.findIndex(
        (other) => other.severity === issue.severity && other.message === issue.message,
      ) === index,
  );

type FieldView = {
  key: string;
  label: string;
  group: string;
  kind: FieldDefinition['kind'];
  /** Text, one of `options`, `true`/`false`/empty, a list, the YAML text, or the dependency rows. */
  value: unknown;
  options?: string[];
  issues: FieldIssue[];
};

const fieldValue = (skill: SkillDocument, field: FieldDefinition): unknown => {
  const raw = rawValue(skill, field);

  switch (field.kind) {
    case 'list':
    case 'tools':
      return readList(raw, field.split);
    case 'boolean':
      return readBoolean(raw);
    case 'draft':
      return field.draft ? skill.drafts[field.draft] : '';
    case 'dependencies':
      return readDependencies(skill);
    default:
      return readText(raw);
  }
};

/** The issues the page shows under each field and the folder name, in the page's order. */
const issuesByKey = (
  page: SkillEditorPage,
  results: SkillResults,
): Record<string, FieldIssue[]> => {
  const skill = page.skill();
  const own = checkFields(skill, page.target());
  const errors = page.draftErrors();
  const visible = [...fields.filter((field) => field.groups[page.target()]).map(({ key }) => key)];
  const found: Record<string, FieldIssue[]> = {};

  for (const key of [...visible, 'directory']) {
    const field = fields.find((candidate) => candidate.key === key);
    const context = field ? ruleContext(field, page.target()) : null;
    // The rule editors show their own notes about each rule, beside the page's.
    const ruleNotes =
      field && context
        ? readList(rawValue(skill, field), field.split).flatMap((rule) => [
            ...ruleIssues(rule, context),
            ...(context === 'remove' && LOCKED_TOOLS[rule]
              ? [{ severity: 'warning' as const, message: LOCKED_TOOLS[rule] }]
              : []),
          ])
        : [];
    const issues: FieldIssue[] = uniqueIssues([
      ...(results.fieldIssues[key] ?? []),
      ...(own[key] ?? []),
      ...ruleNotes,
      ...(key in errors && errors[key as DraftKey]
        ? [{ severity: 'error' as const, message: errors[key as DraftKey] ?? '' }]
        : []),
    ]);
    if (issues.length > 0) found[key] = issues;
  }

  return found;
};

/** What the page shows below the editor: the verdict, the notes, and the files an export writes. */
const answer = async (page: SkillEditorPage): Promise<object> => {
  await page.settled();

  const skill = page.skill();
  const target = page.target();
  const results = await page.analyze();
  const blank = isBlankSkill(skill);
  const issues = [
    ...results.issues,
    ...Object.values(page.draftErrors()).flatMap((message) =>
      message ? [{ severity: 'error' as const, message }] : [],
    ),
  ];
  const skillFile = results.files[0];
  const lineCount = skillFile ? skillFile.text.split('\n').length : 0;

  return {
    target,
    targetName: targetNames[target],
    // The page's own words: headline, tone, detail, and next steps, then every issue behind them.
    verdict: {
      ...describeVerdict(
        skillVerdict(target, issues, blank, effectiveDirectory(skill), results.files.length),
      ),
      issues,
    },
    fieldIssues: issuesByKey(page, results),
    notWritten: notWrittenFor(skill, target),
    keptAsIs: unknownKeys(skill),
    folderName: effectiveDirectory(skill),
    skillFileLines: lineCount,
    skillFileOverRecommendedLength: lineCount > RECOMMENDED_LINES,
    files: results.files.map(({ path, fileName, mediaType, text }) => ({
      path,
      fileName,
      mediaType,
      text,
    })),
  };
};

/** Every field the page shows for the current target, with its value. */
const inputs = (page: SkillEditorPage, issues: Record<string, FieldIssue[]>): object => {
  const skill = page.skill();
  const target = page.target();

  return {
    folderNameOverride: skill.directoryName ?? '',
    body: skill.body,
    bodyLines: skill.body === '' ? 0 : skill.body.split('\n').length,
    fields: groupOrder[target].flatMap((group) =>
      fieldsFor(target, group).map((field): FieldView => ({
        key: field.key,
        label: field.label,
        group: groups[group].title,
        kind: field.kind,
        value: fieldValue(skill, field),
        ...(field.kind === 'select' && field.options
          ? { options: [...page.options[field.options]] }
          : {}),
        issues: issues[field.key] ?? [],
      })),
    ),
  };
};

const history = (page: SkillEditorPage): object => ({ history: page.history() });

const settleAndAnswer = async (page: SkillEditorPage): Promise<object> => ({
  ok: true,
  ...(await answer(page)),
});

const settableKeys = fields
  .filter((field) => field.kind !== 'draft' && field.kind !== 'dependencies')
  .map((field) => field.key) as [string, ...string[]];

const otherTarget = (target: Target): Target => (target === 'claude' ? 'codex' : 'claude');

const notShown = (key: string, target: Target, field: FieldDefinition): InvalidInput => {
  const shownFor = (Object.keys(field.groups) as Target[]).map((name) => targetNames[name]);

  return fail(
    `"${key}" isn't shown for ${targetNames[target]}, only for ${shownFor.join(' and ')}. Call set_target with "${otherTarget(target)}" first.`,
  );
};

const needsCodex = (page: SkillEditorPage): InvalidInput | null =>
  page.target() === 'codex'
    ? null
    : fail(
        'Tool dependencies are written to agents/openai.yaml, which only the Codex target shows. Call set_target with "codex" first.',
      );

const dependencyIndex = (page: SkillEditorPage, index: number): InvalidInput | null => {
  const count = readDependencies(page.skill()).length;
  if (index < count) return null;

  return fail(
    count === 0
      ? 'There are no tool dependencies yet. Call add_tool_dependency first.'
      : `There is no tool dependency at index ${index}; use 0 to ${count - 1}.`,
  );
};

const dependencyFields = {
  type: z.string().max(MAXIMUM_TEXT).optional().describe('What kind of tool: for example `mcp`.'),
  value: z
    .string()
    .max(MAXIMUM_TEXT)
    .optional()
    .describe('The tool’s identifier: for example an MCP server name.'),
  description: z.string().max(MAXIMUM_TEXT).optional().describe('What the tool is for. Optional.'),
  transport: z
    .string()
    .max(MAXIMUM_TEXT)
    .optional()
    .describe('How to reach it: for example `streamable_http`.'),
  url: z.string().max(MAXIMUM_TEXT).optional().describe('Where an MCP server lives. Optional.'),
  command: z
    .string()
    .max(MAXIMUM_TEXT)
    .optional()
    .describe('The command that starts an MCP server. Optional.'),
};

export const createWebMcpTools = (page: SkillEditorPage): ExperimentTool[] => [
  defineTool({
    name: 'get_skill',
    title: 'Read the skill and its verdict',
    description:
      'Returns everything the page shows: the target, every field the editor offers for it with its current value and its issues, the body, the verdict (headline, tone, detail, what to do next, and every error and warning), whether Undo and Redo have a step to take, what the export leaves out, the keys kept as-is, and the full text of each file an export would write. Call it first to see which field keys exist.',
    input: z.object({}),
    readOnly: true,
    untrustedContent: true,
    run: async () => {
      const state = (await answer(page)) as { fieldIssues: Record<string, FieldIssue[]> };

      return {
        ok: true,
        ...state,
        ...inputs(page, state.fieldIssues),
        load: page.load(),
        history: page.history(),
      };
    },
  }),
  defineTool({
    name: 'set_field',
    title: 'Set a frontmatter field',
    description:
      'Sets one field the editor shows for the current target, as typing in it or choosing from it would, and returns the new verdict and files. Text and select fields take a string; list fields (`allowed-tools`, `disallowed-tools`, `arguments`, `paths`, and the like) take an array of strings. Boolean fields take "true" or "false". An empty string or empty array removes the field. The structured YAML fields have set_draft, and the Codex tool dependencies have their own tools.',
    input: z.object({
      key: z
        .enum(settableKeys)
        .describe(
          'The field’s key, as get_skill lists it: for example `description`, `allowed-tools`, `interface.display_name`, `policy.allow_implicit_invocation`.',
        ),
      value: z
        .union([
          z.string().max(MAXIMUM_TEXT),
          z.array(z.string().max(MAXIMUM_TEXT)).max(MAXIMUM_ITEMS),
        ])
        .describe(
          'A string for text, select, and boolean fields ("true" or "false"); an array of strings for list fields. Empty clears the field.',
        ),
    }),
    untrustedContent: true,
    run: async ({ key, value }) => {
      const field = fields.find((candidate) => candidate.key === key);
      const target = page.target();

      if (!field) return fail(`There is no field "${key}". Call get_skill to see the keys.`);
      if (!field.groups[target]) return notShown(key, target, field);

      const isList = field.kind === 'list' || field.kind === 'tools';
      if (isList && !Array.isArray(value)) {
        return fail(`"${key}" is a list. Send an array of strings, or [] to clear it.`);
      }
      if (!isList && typeof value !== 'string') {
        return fail(`"${key}" takes one string. Send "" to clear it.`);
      }

      if (field.kind === 'boolean' && !['', 'true', 'false'].includes(value as string)) {
        return fail(`"${key}" is "true", "false", or "" to unset it.`);
      }

      if (field.kind === 'select') {
        const offered = field.options ? page.options[field.options] : [];
        if (value !== '' && !offered.includes(value as string)) {
          return fail(`"${key}" is one of ${offered.join(', ')}, or "" to unset it.`);
        }
      }

      let next: string | string[] = value;
      if (Array.isArray(next)) {
        next = next.map((item) => item.trim()).filter((item) => item !== '');

        next = [...new Set(next)];

        // The page's rule editors only add a rule that passes these checks.
        const context = ruleContext(field, target);
        if (context === 'remove') {
          const before = readList(rawValue(page.skill(), field), field.split);
          const locked = next.find((rule) => LOCKED_TOOLS[rule] && !before.includes(rule));
          if (locked) return fail(LOCKED_TOOLS[locked] ?? '');
        }
        if (context) {
          const broken = next.flatMap((rule) =>
            ruleIssues(rule, context)
              .filter((issue) => issue.severity === 'error')
              .map((issue) => issue.message),
          );
          if (broken.length > 0) return fail(broken.join(' '));
        }
      }

      page.update(writeField(page.skill(), field, next));

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'set_body',
    title: 'Set the skill body',
    description:
      'Replaces the Markdown body of SKILL.md, the steps the agent follows once the skill loads, and returns the new verdict and files. An empty string empties the body.',
    input: z.object({
      body: z
        .string()
        .max(MAXIMUM_TEXT)
        .describe('The Markdown after the frontmatter. Replaces the whole body.'),
    }),
    untrustedContent: true,
    run: async ({ body }) => {
      page.update({ ...page.skill(), body });

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'set_folder_name',
    title: 'Set the folder name',
    description:
      'Sets the folder SKILL.md goes in, which the skill’s name has to match. An empty string follows the name instead. Returns the new verdict and files, whose paths start with the folder.',
    input: z.object({
      folderName: z
        .string()
        .max(255)
        .describe('The folder name, such as `release-notes`, or an empty string to use the name.'),
    }),
    untrustedContent: true,
    run: async ({ folderName }) => {
      page.update({ ...page.skill(), directoryName: folderName === '' ? null : folderName });

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'set_draft',
    title: 'Set a structured YAML field',
    description:
      'Sets `hooks` (Claude Code only) or `metadata` from YAML text, as typing in its box does, and returns the new verdict and files. YAML that does not parse is kept in the box with its error, which the result lists under the field’s issues; the skill’s value then stays as it was. An empty string clears the field.',
    input: z.object({
      key: z.enum(draftKeys as [DraftKey, ...DraftKey[]]).describe('Which structured field.'),
      yaml: z
        .string()
        .max(MAXIMUM_TEXT)
        .describe(
          'The field as YAML text. For `metadata`, a mapping of strings, such as `version: "2"`; `short-description` has its own field.',
        ),
    }),
    untrustedContent: true,
    run: async ({ key, yaml }) => {
      const field = fields.find((candidate) => candidate.draft === key);
      const target = page.target();

      if (field && !field.groups[target]) return notShown(key, target, field);

      await page.updateDraft(key, yaml);

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'add_tool_dependency',
    title: 'Add a Codex tool dependency',
    description:
      'Adds a row to the tools the skill depends on, written to agents/openai.yaml, and returns its index with the new verdict and files. Only the Codex target shows it. Any value given fills the row; the rest stay blank, and a row with a blank `type` or `value` is reported as an error until it is filled in.',
    input: z.object(dependencyFields),
    untrustedContent: true,
    run: async (entry) => {
      const unavailable = needsCodex(page);
      if (unavailable) return unavailable;

      const index = readDependencies(page.skill()).length;
      let next = addDependency(page.skill());
      for (const key of dependencyKeys) {
        const text = entry[key];
        if (text !== undefined && text !== '') next = setDependency(next, index, key, text);
      }
      page.update(next);

      return { index, ...(await settleAndAnswer(page)) };
    },
  }),
  defineTool({
    name: 'set_tool_dependency',
    title: 'Edit a Codex tool dependency',
    description:
      'Sets one key of one row of the skill’s tool dependencies, as typing in that row does, and returns the new verdict and files. An empty string removes an optional key; `type` and `value` stay blank so the row keeps its place. Only the Codex target shows it.',
    input: z.object({
      index: z
        .number()
        .int()
        .min(0)
        .describe('Which row, counting from 0, as get_skill lists them.'),
      key: z.enum(dependencyKeys).describe('Which key of the row to set.'),
      text: z.string().max(MAXIMUM_TEXT).describe('The new value. Empty removes an optional key.'),
    }),
    untrustedContent: true,
    run: async ({ index, key, text }) => {
      const unavailable = needsCodex(page) ?? dependencyIndex(page, index);
      if (unavailable) return unavailable;

      page.update(setDependency(page.skill(), index, key, text));

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'remove_tool_dependency',
    title: 'Remove a Codex tool dependency',
    description:
      'Removes one row of the skill’s tool dependencies, and returns the new verdict and files. Removing the last row drops agents/openai.yaml from the export when nothing else is set there. Only the Codex target shows it.',
    input: z.object({
      index: z
        .number()
        .int()
        .min(0)
        .describe('Which row, counting from 0, as get_skill lists them.'),
    }),
    untrustedContent: true,
    run: async ({ index }) => {
      const unavailable = needsCodex(page) ?? dependencyIndex(page, index);
      if (unavailable) return unavailable;

      page.update(removeDependency(page.skill(), index));

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'set_target',
    title: 'Switch between Claude Code and Codex',
    description:
      'Chooses which tool the skill is shown, checked, and exported for. Fields the other tool does not read stay in the document and come back when you switch back. Returns the new verdict and files.',
    input: z.object({
      target: z.enum(['claude', 'codex']).describe('`claude` for Claude Code, `codex` for Codex.'),
    }),
    untrustedContent: true,
    run: async ({ target }) => {
      page.setTarget(target);

      return settleAndAnswer(page);
    },
  }),
  defineTool({
    name: 'load_sample',
    title: 'Load the sample skill',
    description:
      'Replaces the document with the page’s sample skill, as the "Load the sample" button does, and returns the new verdict and files. Edits made so far are discarded.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');

      page.loadSample();

      return { ...(await settleAndAnswer(page)), status: page.load().status };
    },
  }),
  defineTool({
    name: 'start_blank',
    title: 'Start a blank skill',
    description:
      'Empties the document, as the "Start blank" button does, and returns the new verdict (which says there is nothing to check yet) and files. Edits made so far are discarded.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');

      page.startBlank();

      return { ...(await settleAndAnswer(page)), status: page.load().status };
    },
  }),
  defineTool({
    name: 'load_skill_files',
    title: 'Load a skill from file contents',
    description:
      'Loads a skill from the text of its files, in place of dropping or choosing a SKILL.md or a skill folder. Give each file’s path inside the folder, such as `pdf-forms/SKILL.md` and `pdf-forms/agents/openai.yaml`, and its contents. The page picks the skill the way a drop does, switches to the target the files imply, and reports what it loaded, with notes on files it left alone. A file that does not parse, or is over 1 MB, changes nothing and comes back as an error. Returns the new verdict and files. The text is read in the browser and is not uploaded.',
    input: z.object({
      files: z
        .array(
          z.object({
            path: z
              .string()
              .min(1)
              .describe(
                'The file’s path as a drop would report it, such as `pdf-forms/SKILL.md` or `SKILL.md`.',
              ),
            contents: z
              .string()
              .max(MAXIMUM_TEXT)
              .describe('The whole file as text, at most 1,000,000 characters.'),
          }),
        )
        .min(1)
        .max(MAXIMUM_ITEMS)
        .describe(
          'The files of one skill folder, or a single SKILL.md. Files other than SKILL.md and agents/openai.yaml are counted and left alone.',
        ),
    }),
    untrustedContent: true,
    run: async ({ files }) => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');

      await page.loadFiles(files.map(({ path, contents }) => ({ path, text: contents })));
      await page.settled();

      const { status, error, notes } = page.load();
      if (error) return fail(error);

      return { status, notes, ...(await settleAndAnswer(page)) };
    },
  }),
  defineTool({
    name: 'paste_skill',
    title: 'Load a skill from pasted text',
    description:
      'Reads the text of one SKILL.md as the page’s "Paste a SKILL.md instead" box does, and loads it as a file load does. It first drops a byte order mark, Windows line endings, and a Markdown code fence wrapped around the whole text, and the result lists notes about anything it changed or assumed. Text with no frontmatter loads as the body. Frontmatter that never closes, or YAML that does not parse, changes nothing and comes back as an error. Returns the new verdict and files. The text is read in the browser and is not uploaded.',
    input: z.object({
      text: z
        .string()
        .max(MAXIMUM_TEXT)
        .describe('The whole SKILL.md as text, at most 1,000,000 characters.'),
    }),
    untrustedContent: true,
    run: async ({ text }) => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');

      await page.loadPasted(text);
      await page.settled();

      const { status, error, notes } = page.load();
      if (error) return fail(error);

      return { status, notes, ...(await settleAndAnswer(page)) };
    },
  }),
  defineTool({
    name: 'undo_edit',
    title: 'Undo the last change',
    description:
      'Steps the document back one change, as the Undo button does. A change is one run of typing in a field, a field set, a sample or blank start, or a file load. Undoing a file load that changed the target puts the earlier target back; switching the target by hand is not a step. Returns the new verdict and files, and whether more can be undone or redone. Fails when there is nothing to undo.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');
      if (!page.undo()) return fail('There is nothing to undo.');

      return { ...history(page), ...(await settleAndAnswer(page)) };
    },
  }),
  defineTool({
    name: 'redo_edit',
    title: 'Redo the change that was undone',
    description:
      'Steps the document forward one change after an undo, as the Redo button does. Returns the new verdict and files, and whether more can be undone or redone. Fails when there is nothing to redo, which includes after any new edit.',
    input: z.object({}),
    untrustedContent: true,
    run: async () => {
      if (page.load().busy) return fail('The page is still reading files. Try again in a moment.');
      if (!page.redo()) return fail('There is nothing to redo.');

      return { ...history(page), ...(await settleAndAnswer(page)) };
    },
  }),
  defineTool({
    name: 'get_export_file',
    title: 'Get an exported file',
    description:
      'Returns the text the Copy and Download buttons give for one exported file: its path in the skill’s folder, its download name, its media type, and its text. `openai.yaml` exists only for Codex, and only once an option from agents/openai.yaml is set.',
    input: z.object({
      fileName: z
        .enum(['SKILL.md', 'openai.yaml'])
        .describe('Which file: the one the export writes as `SKILL.md` or as `openai.yaml`.'),
    }),
    readOnly: true,
    untrustedContent: true,
    run: async ({ fileName }) => {
      await page.settled();

      const results = await page.analyze();
      const file = results.files.find((candidate) => candidate.fileName === fileName);
      if (!file) {
        return fail(
          `The ${targetNames[page.target()]} export has no ${fileName}. It writes: ${results.files.map((candidate) => candidate.fileName).join(', ')}.`,
        );
      }

      return { ok: true, ...file };
    },
  }),
];
