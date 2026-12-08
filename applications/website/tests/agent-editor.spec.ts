import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { expectAlignedVerdictPanel } from './helpers/verdict-panel';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

const editorPath = '/experiments/agent-editor';

// Made-up agents: a Claude Code subagent with a key Claude Code doesn't read,
// and a Codex agent with a config.toml key the editor keeps as-is.
const claudeFixture = fileURLToPath(
  new URL('./fixtures/agent-editor/test-writer.md', import.meta.url),
);
const codexFixture = fileURLToPath(
  new URL('./fixtures/agent-editor/docs-writer.toml', import.meta.url),
);

const verdict = (page: Page) => page.getByTestId('verdict');
const preview = (page: Page) => page.getByTestId('export-preview');
const fileInput = (page: Page) => page.locator('input[type="file"]:not([webkitdirectory])');

/** The live region under the starting-point buttons, where the page says what the last choice did. */
const startingStatus = (page: Page): Locator =>
  page
    .getByRole('group', { name: 'Starting point for the agent' })
    .locator('..')
    .getByRole('status');

const chooseTarget = async (page: Page, label: 'Claude Code' | 'Codex'): Promise<void> => {
  await page
    .locator('fieldset', { hasText: 'Export for' })
    .getByText(label, { exact: true })
    .click();
  await expect(page.getByRole('radio', { name: label })).toBeChecked();
};

/** Opens every collapsed group of settings, so their fields count toward the page width. */
const openEveryGroup = (page: Page): Promise<void> =>
  page
    .getByRole('main')
    .locator('details')
    .evaluateAll((groups) =>
      groups.forEach((group) => {
        if (group instanceof HTMLDetailsElement) group.open = true;
      }),
    );

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the sample’s verdict and exported file before anything runs', async ({ page }) => {
    const response = await page.goto(editorPath);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Agent Editor' })).toBeVisible();
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
    await expect(preview(page)).toContainText('name: code-reviewer');
    await expect(preview(page)).toContainText('tools:');
    await expect(page.locator('#agent-name')).toBeDisabled();
  });
});

test('passes the sample cleanly for both tools', async ({ page }) => {
  await openExperiment(page, editorPath);

  await expect(verdict(page)).toHaveText('Ready for Claude Code');
  await expect(page.getByTestId('verdict-issues')).toHaveCount(0);

  await chooseTarget(page, 'Codex');
  await expect(verdict(page)).toHaveText('Ready for Codex');
  await expect(preview(page)).not.toContainText('sandbox_mode');
  await expect(preview(page)).toContainText("developer_instructions = '''");
});

test('updates the verdict and preview as a field changes', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.locator('#agent-name').fill('reviewer:plugin');
  await expect(verdict(page)).toHaveText('1 error to fix');
  await expect(page.getByTestId('verdict-issues')).toContainText('leave out colons');
  await expect(preview(page)).toContainText('name: reviewer:plugin');

  await page.locator('#agent-name').fill('code-reviewer');
  await expect(verdict(page)).toHaveText('Ready for Claude Code');
});

test('keeps every setting when switching tools and back', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.locator('#agent-claude-permissionMode').selectOption('plan');
  await expect(preview(page)).toContainText('permissionMode: plan');

  await chooseTarget(page, 'Codex');
  await expect(page.getByTestId('not-written')).toContainText('tools, permissionMode');
  await expect(preview(page)).not.toContainText('permissionMode');
  await page.locator('#agent-codex-sandbox_mode').selectOption('read-only');
  await expect(preview(page)).toContainText('sandbox_mode = "read-only"');

  await chooseTarget(page, 'Claude Code');
  await expect(preview(page)).toContainText('permissionMode: plan');
  await expect(preview(page)).toContainText('tools:\n  - Read\n  - Grep\n  - Glob');
  await expect(page.getByTestId('not-written')).toContainText('sandbox_mode');
});

test('shows the sample’s tools as the read-only preset and writes a new preset', async ({
  page,
}) => {
  await openExperiment(page, editorPath);

  const tools = page.getByTestId('group-claude-tools');
  await expect(tools.getByRole('button', { name: 'Read-only', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await tools.getByRole('button', { name: 'Read and edit', exact: true }).click();
  await expect(preview(page)).toContainText(
    'tools:\n  - Read\n  - Grep\n  - Glob\n  - Edit\n  - Write\n',
  );
  await expect(verdict(page)).toHaveText('Ready for Claude Code');
});

test('keeps the last tool on, since Claude Code won’t launch an agent with none', async ({
  page,
}) => {
  await openExperiment(page, editorPath);

  const tools = page.getByTestId('group-claude-tools');
  await tools.getByRole('checkbox', { name: /^Grep\b/ }).uncheck();
  await tools.getByRole('checkbox', { name: /^Glob\b/ }).uncheck();

  const read = tools.getByRole('checkbox', { name: /^Read\b/ });
  await expect(read).toBeChecked();
  await expect(read).toBeDisabled();
  await expect(tools).toContainText('The last tool stays on');
  await expect(preview(page)).toContainText('tools:\n  - Read\n');
});

test('writes disallowedTools when a tool is unchecked while inheriting', async ({ page }) => {
  await openExperiment(page, editorPath);

  const tools = page.getByTestId('group-claude-tools');
  await tools.getByRole('button', { name: 'Everything', exact: true }).click();
  await expect(preview(page)).not.toContainText('tools:');

  await tools.getByRole('checkbox', { name: /^Bash\b/ }).uncheck();
  await expect(preview(page)).toContainText('disallowedTools:\n  - Bash\n');
  await expect(preview(page)).not.toHaveText(/^tools:/m);
});

test('adds a Codex skill rule that turns a skill off', async ({ page }) => {
  await openExperiment(page, editorPath);
  await chooseTarget(page, 'Codex');

  const tools = page.getByTestId('group-codex-tools');
  await expect(tools).toContainText('Codex inherits the parent session’s sandbox.');
  await expect(tools.getByTestId('no-effect').first()).toBeVisible();

  await tools.getByRole('button', { name: 'Add a rule' }).click();
  await page.locator('#agent-codex-skills-rule-0-target').fill('deploy');
  await expect(preview(page)).toContainText('[[skills.config]]\nname = "deploy"\nenabled = false');
  await expect(verdict(page)).toHaveText('Ready for Codex');
});

test('loads a Claude Code agent file into the form', async ({ page }) => {
  await openExperiment(page, editorPath);

  await fileInput(page).setInputFiles(claudeFixture);
  await expect(page.getByText('Loaded test-writer.md as a Claude Code agent.')).toBeVisible();

  await expect(page.locator('#agent-name')).toHaveValue('test-writer');
  await expect(page.locator('#agent-model')).toHaveValue('haiku');
  await expect(page.locator('#agent-claude-effort')).toHaveValue('high');
  await expect(page.getByTestId('kept-as-is')).toContainText('team');
  await expect(verdict(page)).toHaveText('Ready for Claude Code, with 1 warning');
  // An untouched file exports exactly as it was read, comments included.
  await expect(preview(page)).toHaveText(await readFile(claudeFixture, 'utf8'));
});

test('loads a Codex agent file and switches to Codex', async ({ page }) => {
  await openExperiment(page, editorPath);

  await fileInput(page).setInputFiles(codexFixture);
  await expect(page.getByText('Loaded docs-writer.toml as a Codex agent.')).toBeVisible();

  await expect(page.getByRole('radio', { name: 'Codex' })).toBeChecked();
  await expect(page.locator('#agent-name')).toHaveValue('docs-writer');
  await expect(page.locator('#agent-codex-sandbox_mode')).toHaveValue('workspace-write');
  await expect(page.getByTestId('kept-as-is')).toContainText('approval_policy');
  await expect(verdict(page)).toHaveText('Ready for Codex');
  await expect(preview(page)).toContainText('approval_policy = "on-request"');
});

test('asks which agent to load when several arrive together', async ({ page }) => {
  await openExperiment(page, editorPath);

  await fileInput(page).setInputFiles([claudeFixture, codexFixture]);
  await expect(page.getByText('Found 2 agent files. Pick one below.')).toBeVisible();

  await page.getByRole('button', { name: 'docs-writer.toml' }).click();
  await expect(page.locator('#agent-name')).toHaveValue('docs-writer');
});

test('leaves the document alone when a file doesn’t parse', async ({ page }) => {
  await openExperiment(page, editorPath);

  await fileInput(page).setInputFiles({
    name: 'broken.toml',
    mimeType: 'application/toml',
    buffer: Buffer.from('name = "unterminated'),
  });
  // A file that fails is reported under the drop zone, not down at the paste box.
  await expect(page.getByTestId('drop-error')).toContainText('isn’t valid TOML');
  await expect(page.getByTestId('paste-error')).toHaveCount(0);
  await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');
});

test('downloads the file for the chosen tool', async ({ page }) => {
  await openExperiment(page, editorPath);

  const [markdown] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download code-reviewer.md' }).click(),
  ]);
  expect(markdown.suggestedFilename()).toBe('code-reviewer.md');
  expect(await readFile(await markdown.path(), 'utf8')).toMatch(/^---\nname: code-reviewer\n/);

  await chooseTarget(page, 'Codex');
  const [toml] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download code-reviewer.toml' }).click(),
  ]);
  expect(toml.suggestedFilename()).toBe('code-reviewer.toml');
  expect(await readFile(await toml.path(), 'utf8')).toContain("developer_instructions = '''");
});

test('starts blank, waits for something to check, then flags what’s missing', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.locator('#agent-name')).toHaveValue('');
  // An empty form has nothing wrong with it yet: no red count, no list of schema errors.
  await expect(verdict(page)).toHaveText('Nothing to check yet');
  await expect(page.getByTestId('verdict-tone')).toHaveCount(0);

  await page.locator('#agent-name').fill('reviewer');
  await expect(verdict(page)).toHaveText(/errors? to fix/);

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.getByText('Loaded the sample agent.')).toBeVisible();
  // Loading the sample is not an edit, so the page still says it is showing the sample.
  await expect(page.getByTestId('sample-note')).toBeVisible();
  await expect(verdict(page)).toHaveText('Ready for Claude Code');
});

test('takes down the starting-point message once the reader edits or switches tool', async ({
  page,
}) => {
  await openExperiment(page, editorPath);
  const status = startingStatus(page);

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(status).toHaveText('Loaded the sample agent.');
  await expect(page.getByTestId('sample-note')).toBeVisible();

  // Once a field changes the page no longer shows the sample, so neither note may claim it does.
  await page.locator('#agent-name').fill('mine');
  await expect(page.getByTestId('sample-note')).toHaveCount(0);
  await expect(status).toHaveText('');

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(status).toHaveText('Loaded the sample agent.');
  await chooseTarget(page, 'Codex');
  await expect(status).toHaveText('');

  // The undo note goes the same way, but only after the next change, not before.
  await page.locator('#agent-name').fill('first-name');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(status).toHaveText('Undid the last change.');
  await page.locator('#agent-name').fill('second-name');
  await expect(status).toHaveText('');
});

test('leads with the starting point and the tool choice, above the form', async ({ page }) => {
  for (const size of [
    { width: 1280, height: 800 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(size);
    await openExperiment(page, editorPath);

    const name = await page.locator('#agent-name').boundingBox();
    const toggle = await page.getByRole('group', { name: 'Export for' }).boundingBox();
    const sampleNote = await page.getByTestId('sample-note').boundingBox();
    expect(toggle?.y).toBeLessThan(name?.y ?? 0);
    expect(sampleNote?.y).toBeLessThan(name?.y ?? 0);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await openExperiment(page, editorPath);
  await expect(page.getByTestId('sample-note')).toContainText('sample code reviewer');
  await expect(page.getByRole('button', { name: 'Start blank' })).toBeInViewport();

  await page.locator('#agent-name').fill('mine');
  await expect(page.getByTestId('sample-note')).toHaveCount(0);
});

test('opens the system prompt by default', async ({ page }) => {
  await openExperiment(page, editorPath);

  await expect(page.getByTestId('body-section')).toHaveAttribute('open', '');
});

test('says what to do next, and what a Codex file leaves behind', async ({ page }) => {
  await openExperiment(page, editorPath);

  await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');
  await expect(page.getByTestId('verdict-steps')).toContainText('.claude/agents/code-reviewer.md');

  await page.locator('#agent-name').fill('reviewer:plugin');
  await expect(page.getByTestId('verdict-tone')).toHaveText('Needs a fix');
  await expect(page.getByTestId('verdict-steps')).toContainText('Fix the error');

  await page.locator('#agent-name').fill('code-reviewer');
  await chooseTarget(page, 'Codex');
  await expect(verdict(page)).toHaveText('Ready for Codex');
  await expect(page.getByTestId('verdict-tone')).toHaveText('Worth a look');
  await expect(page.getByTestId('verdict-steps')).toContainText('tools');
});

test('undoes and redoes edits with the buttons', async ({ page }) => {
  await openExperiment(page, editorPath);

  const undoButton = page.getByRole('button', { name: 'Undo', exact: true });
  const redoButton = page.getByRole('button', { name: 'Redo', exact: true });
  await expect(undoButton).toBeDisabled();
  await expect(redoButton).toBeDisabled();

  await page.locator('#agent-name').fill('first-name');
  await expect(undoButton).toBeEnabled();

  await page.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.locator('#agent-name')).toHaveValue('');

  await undoButton.click();
  await expect(page.locator('#agent-name')).toHaveValue('first-name');
  await expect(page.getByText('Undid the last change.')).toBeVisible();

  await undoButton.click();
  await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');
  await expect(undoButton).toBeDisabled();

  await redoButton.click();
  await expect(page.locator('#agent-name')).toHaveValue('first-name');
});

test('a blank agent still shows structured text that does not parse', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.getByRole('button', { name: 'Start blank' }).click();
  await expect(verdict(page)).toHaveText('Nothing to check yet');

  await page.locator('summary', { hasText: 'MCP servers and hooks' }).click();
  await page.getByRole('textbox', { name: /^Hooks/ }).fill('PreToolUse: [');

  await expect(page.getByText(/This isn’t valid YAML/).first()).toBeVisible();
  await expect(verdict(page)).toHaveText('1 error to fix');
});

test('undoing another change keeps structured text that does not parse yet', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.locator('summary', { hasText: 'MCP servers and hooks' }).click();
  const hooks = page.getByRole('textbox', { name: /^Hooks/ });
  const unfinished = 'PreToolUse: [';

  await hooks.fill(unfinished);
  await expect(page.getByText(/This isn’t valid YAML/).first()).toBeVisible();

  await page.locator('#agent-name').fill('renamed');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();

  await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');
  await expect(hooks).toHaveValue(unfinished);
  await expect(page.getByText(/This isn’t valid YAML/).first()).toBeVisible();

  // The unfinished text is a step of its own, so a second undo takes it out and redo brings it back.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(hooks).not.toHaveValue(unfinished);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(hooks).toHaveValue(unfinished);
});

test('undoes with the keyboard outside a text field only', async ({ page }) => {
  await openExperiment(page, editorPath);

  await page.locator('#agent-name').fill('first-name');
  await page.getByRole('heading', { level: 1, name: 'Agent Editor' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');

  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('#agent-name')).toHaveValue('first-name');
});

test('loads an agent file pasted as text', async ({ page }) => {
  await openExperiment(page, editorPath);

  const paste = page.getByLabel('Or paste an agent file');
  const load = page.getByRole('button', { name: 'Load pasted text' });

  // The button works on an empty box and says what is missing, rather than sitting greyed out.
  await load.click();
  // A paste that fails is reported under the paste box, not up at the drop zone.
  await expect(page.getByTestId('paste-error')).toContainText(
    'Paste the contents of an agent file first.',
  );
  await expect(page.getByTestId('drop-error')).toHaveCount(0);

  await paste.fill('You are a helpful reviewer.');
  await load.click();
  await expect(page.getByTestId('paste-error')).toContainText('doesn’t look like an agent file');
  await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');

  await paste.fill(`\`\`\`markdown\n${await readFile(claudeFixture, 'utf8')}\`\`\``);
  await load.click();
  await expect(page.getByTestId('paste-message')).toContainText(
    'Loaded the pasted text as a Claude Code agent.',
  );
  await expect(page.locator('#agent-name')).toHaveValue('test-writer');
  await expect(paste).toHaveValue(/test-writer/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`never scrolls sideways at 360 pixels wide in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openExperiment(page, editorPath);

    const longName = 'a-very-long-agent-name-without-any-spaces-'.repeat(6).replace(/-$/, '');
    await page.locator('#agent-name').fill(longName);
    await page.locator('#agent-model').fill(`claude-${'x'.repeat(120)}`);
    await expect(preview(page)).toContainText(longName);
    await openEveryGroup(page);
    expect(await horizontalOverflow(page)).toBe(0);

    await chooseTarget(page, 'Codex');
    await expect(verdict(page)).toContainText(/Codex|to fix/);
    await page.getByRole('button', { name: 'Add a rule' }).click();
    await page.locator('#agent-codex-skills-rule-0-target').fill(longName);
    await expect(preview(page)).toContainText(longName);
    await openEveryGroup(page);
    expect(await horizontalOverflow(page)).toBe(0);
  });
}

test.describe('as WebMCP tools', () => {
  type Answer = {
    ok: boolean;
    error?: string;
    verdict: { headline: string };
    file: { name: string; text: string };
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, editorPath);
    await expect.poll(async () => (await listTools(page)).length).toBe(14);
  };

  test('an agent sets a field and the page shows the verdict and file', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'agent_editor_set_basics', {
      name: 'reviewer:plugin',
    });

    expect(result.verdict.headline).toMatch(/\d+ errors? to fix$/);
    await expect(page.locator('#agent-name')).toHaveValue('reviewer:plugin');
    await expect(verdict(page)).toHaveText(result.verdict.headline);
    await expect(preview(page)).toContainText('name: reviewer:plugin');
  });

  test('an agent loads an agent file given as text', async ({ page }) => {
    await openWithTools(page);

    const text = await readFile(codexFixture, 'utf8');
    const result = await callTool<Answer>(page, 'agent_editor_load_agent_files', {
      files: [{ path: 'docs-writer.toml', text }],
    });

    expect(result.file.name).toBe('docs-writer.toml');
    await expect(page.getByRole('radio', { name: 'Codex' })).toBeChecked();
    await expect(page.locator('#agent-name')).toHaveValue('docs-writer');
  });

  test('an agent undoes a change and gets the page’s verdict words', async ({ page }) => {
    await openWithTools(page);

    await callTool<Answer>(page, 'agent_editor_set_basics', { name: 'reviewer:plugin' });
    const undone = await callTool<Answer & { verdict: { tone: string; steps: string[] } }>(
      page,
      'agent_editor_undo',
    );

    expect(undone.verdict.tone).toBe('good');
    expect(undone.verdict.steps[0]).toContain('code-reviewer.md');
    await expect(page.locator('#agent-name')).toHaveValue('code-reviewer');
    await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');
  });

  test('an agent that sends a bad choice is told why, and nothing changes', async ({ page }) => {
    await openWithTools(page);

    const answer = await callTool<Answer>(page, 'agent_editor_set_field', {
      key: 'permissionMode',
      value: 'not-a-mode',
    });

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('permissionMode');
    await expect(preview(page)).not.toContainText('permissionMode');
  });
});

for (const width of [1280, 375]) {
  test(`the checks panel keeps one text edge and the introduction's width at ${width} pixels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openExperiment(page, editorPath);

    await expectAlignedVerdictPanel(page, 'Checks');
  });
}

test('every group shows the chevron that says it opens', async ({ page }) => {
  await openExperiment(page, editorPath);

  const summaries = page.locator('details[data-testid^="group-"] > summary');
  const count = await summaries.count();
  expect(count).toBeGreaterThan(3);
  for (let index = 0; index < count; index += 1) {
    await expect(summaries.nth(index).locator('svg')).toBeVisible();
  }
});
