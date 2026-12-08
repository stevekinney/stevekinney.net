import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

// Synthetic skills: a Codex skill folder with an agents/openai.yaml and a
// reference file, a Claude Code skill that uses the undocumented
// disallowedTools alias and a key neither tool reads, and a SKILL.md whose
// frontmatter doesn't parse.
const fixtures = fileURLToPath(new URL('./fixtures/skill-editor/', import.meta.url));

const path = '/experiments/skill-editor';

const dropZone = (page: Page): Locator =>
  page.getByRole('group', { name: 'Drop a skill file or folder here' });

const chooseFile = (page: Page, file: string): Promise<void> =>
  dropZone(page).locator('input[type="file"]:not([webkitdirectory])').setInputFiles(file);

const chooseFolder = (page: Page, folder: string): Promise<void> =>
  dropZone(page).locator('input[webkitdirectory]').setInputFiles(folder);

const verdict = (page: Page): Locator => page.getByTestId('verdict');

const preview = (page: Page, filePath: string): Locator =>
  page.getByRole('region', { name: `${filePath} preview` });

const chooseTarget = async (page: Page, target: 'claude' | 'codex'): Promise<void> => {
  await page.locator(`label:has(input[name="skill-target"][value="${target}"])`).click();
  await expect(page.locator(`input[name="skill-target"][value="${target}"]`)).toBeChecked();
};

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the sample’s verdict and exported file before anything runs', async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
    await expect(preview(page, 'release-notes/SKILL.md')).toContainText('name: release-notes');
  });
});

test('opens on a sample that passes for Claude Code', async ({ page }) => {
  await openExperiment(page, path);

  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(
    'Skill Editor',
  );
  await expect(verdict(page)).toHaveText('Ready for Claude Code');
  await expect(page.locator('#skill-name')).toHaveValue('release-notes');
  await expect(preview(page, 'release-notes/SKILL.md')).toContainText(
    'allowed-tools:\n  - Bash(git describe *)',
  );
  await expect(page.getByTestId('line-count')).toContainText('SKILL.md is 32 lines.');
});

test('does not call a blank skill ready', async ({ page }) => {
  await openExperiment(page, path);

  await page.getByRole('button', { name: 'Start blank' }).click();

  await expect(verdict(page)).toHaveText('Nothing to check yet');
  // Warnings about an empty form, listed under "Nothing to check yet", would say two things.
  await expect(page.getByTestId('verdict-issues')).toHaveCount(0);
});

test('says how it went and what to do next, in words as well as color', async ({ page }) => {
  await openExperiment(page, path);

  await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');
  await expect(page.getByTestId('verdict-steps')).toContainText(
    'save it as .claude/skills/release-notes/SKILL.md',
  );

  await page.locator('#skill-name').fill('Release Notes');
  await expect(page.getByTestId('verdict-tone')).toHaveText('Needs a fix');
  await expect(page.getByTestId('verdict-steps')).toContainText('Fix the error listed below');

  await page.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
  await expect(page.getByTestId('verdict-steps')).toContainText('paste a SKILL.md');
});

test('puts the starting point, the target and the verdict above the settings', async ({ page }) => {
  await openExperiment(page, path);

  const startingPoint = page.getByRole('group', { name: 'Starting point for the skill' });
  await expect(startingPoint.getByRole('button', { name: 'Load the sample' })).toBeVisible();
  // The loader sits below the export, as it does on the agent editor, with a link to it up here.
  await expect(page.getByRole('link', { name: 'load or paste its file' })).toHaveAttribute(
    'href',
    '#load-heading',
  );
  await expect(dropZone(page).getByRole('button', { name: 'Choose a file' })).toBeVisible();

  const order = await page.evaluate(() => {
    const position = (element: Element | null): number =>
      element ? [...document.querySelectorAll('*')].indexOf(element) : Number.POSITIVE_INFINITY;
    const settings = document.querySelector('section[aria-label="Skill settings"]');
    return {
      starting: position(document.querySelector('[aria-label="Starting point for the skill"]')),
      target: position(document.querySelector('input[name="skill-target"]')),
      verdict: position(document.querySelector('[data-testid="verdict"]')),
      settings: position(settings),
    };
  });
  expect(order.starting).toBeLessThan(order.settings);
  expect(order.target).toBeLessThan(order.settings);
  expect(order.verdict).toBeLessThan(order.settings);
});

test.describe('undo and redo', () => {
  const undo = (page: Page): Locator => page.getByRole('button', { name: 'Undo', exact: true });
  const redo = (page: Page): Locator => page.getByRole('button', { name: 'Redo', exact: true });

  test('steps a field edit back and forward', async ({ page }) => {
    await openExperiment(page, path);
    await expect(undo(page)).toBeDisabled();
    await expect(redo(page)).toBeDisabled();

    await page.locator('#skill-name').fill('changelog-entry');
    await expect(undo(page)).toBeEnabled();

    await undo(page).click();
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(page.getByText('Undid the last change.')).toBeVisible();
    await expect(redo(page)).toBeEnabled();

    await redo(page).click();
    await expect(page.locator('#skill-name')).toHaveValue('changelog-entry');
  });

  test('brings back the skill that Start blank replaced', async ({ page }) => {
    await openExperiment(page, path);

    await page.getByRole('button', { name: 'Start blank' }).click();
    await expect(page.getByText('Started a blank skill.')).toBeVisible();
    await expect(verdict(page)).toHaveText('Nothing to check yet');

    await undo(page).click();
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
  });

  test('undoes from the keyboard outside a text box', async ({ page }) => {
    await openExperiment(page, path);
    await page.locator('#skill-name').fill('changelog-entry');

    await page.getByRole('heading', { level: 1, name: 'Skill Editor' }).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');

    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(page.locator('#skill-name')).toHaveValue('changelog-entry');
  });
});

test.describe('pasting a SKILL.md', () => {
  const paste = async (page: Page, text: string): Promise<void> => {
    await page.getByLabel('Or paste a SKILL.md').fill(text);
    await page.getByRole('button', { name: 'Load pasted text' }).click();
  };

  test('loads a skill pasted inside a code fence and says it removed the fence', async ({
    page,
  }) => {
    await openExperiment(page, path);
    const text = readFileSync(`${fixtures}format-sql/SKILL.md`, 'utf8');

    await paste(page, `\`\`\`markdown\n${text}\n\`\`\``);

    await expect(page.locator('#skill-name')).toHaveValue('format-sql');
    // What a paste did is said under the paste box, not up in the drop zone.
    await expect(page.getByTestId('paste-message')).toContainText(
      'Loaded SKILL.md for Claude Code.',
    );
    await expect(dropZone(page)).not.toContainText('Loaded SKILL.md');
    await expect(page.getByText('Removed the code fence around what you pasted.')).toBeVisible();
    await expect(page.getByTestId('verdict-tone')).toHaveText('Worth a look');
    await expect(page.getByLabel('Or paste a SKILL.md')).toHaveValue('');
  });

  test('reports frontmatter that never closes and keeps the current skill', async ({ page }) => {
    await openExperiment(page, path);

    await paste(page, '---\nname: broken\n');

    await expect(page.getByTestId('paste-error')).toContainText('never closes');
    await expect(page.getByTestId('drop-error')).toHaveCount(0);
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(page.getByLabel('Or paste a SKILL.md')).toHaveValue('---\nname: broken\n');
  });

  test('asks for text when the box is empty', async ({ page }) => {
    await openExperiment(page, path);

    await page.getByRole('button', { name: 'Load pasted text' }).click();

    await expect(page.getByTestId('paste-error')).toHaveText('Paste a SKILL.md first.');
  });
});

test('updates the preview, the verdict, and the field as a field changes', async ({ page }) => {
  await openExperiment(page, path);

  await page.locator('#skill-name').fill('Release Notes');

  await expect(verdict(page)).toHaveText('1 error to fix');
  await expect(page.getByTestId('verdict-issues')).toContainText('must be lowercase alphanumeric');
  await expect(page.locator('#skill-name-issues')).toContainText('Use lowercase letters');
  await expect(preview(page, 'Release Notes/SKILL.md')).toContainText('name: Release Notes');

  await page.locator('#skill-name').fill('changelog-entry');
  await expect(verdict(page)).toHaveText('Ready for Claude Code');
  await expect(preview(page, 'changelog-entry/SKILL.md')).toContainText('name: changelog-entry');
});

test('keeps Claude-only fields through a switch to Codex and back', async ({ page }) => {
  await openExperiment(page, path);

  await page.locator('#skill-when_to_use').fill('Also when a pull request is labeled release.');
  await expect(preview(page, 'release-notes/SKILL.md')).toContainText('when_to_use: Also when');

  await chooseTarget(page, 'codex');
  await expect(verdict(page)).toHaveText('Ready for Codex');
  await expect(page.locator('#skill-when_to_use')).toHaveCount(0);
  await expect(page.getByTestId('not-written')).toContainText('when_to_use, argument-hint');
  await expect(preview(page, 'release-notes/SKILL.md')).not.toContainText('when_to_use');
  await expect(preview(page, 'release-notes/SKILL.md')).not.toContainText('argument-hint');
  await expect(page.getByRole('heading', { name: 'Export for Codex' })).toBeVisible();

  await chooseTarget(page, 'claude');
  await expect(page.locator('#skill-when_to_use')).toHaveValue(
    'Also when a pull request is labeled release.',
  );
  await expect(preview(page, 'release-notes/SKILL.md')).toContainText('when_to_use: Also when');
});

test.describe('tools', () => {
  test('pre-approves a rule built in the rule editor', async ({ page }) => {
    await openExperiment(page, path);

    await expect(page.locator('details[data-group="tools"]')).toHaveAttribute('open', '');
    await page.locator('#skill-allowed-tools-tool').selectOption('WebFetch');
    await page.locator('#skill-allowed-tools-specifier').fill('domain:docs.example.com');
    await page.getByRole('button', { name: 'Add rule' }).click();

    await expect(page.getByRole('list', { name: 'Pre-approved rules' })).toContainText(
      'WebFetch(domain:docs.example.com)',
    );
    await expect(preview(page, 'release-notes/SKILL.md')).toContainText(
      '  - Read\n  - WebFetch(domain:docs.example.com)\n',
    );
    await expect(verdict(page)).toHaveText('Ready for Claude Code');

    await page.getByRole('button', { name: 'Remove Read' }).click();
    await expect(preview(page, 'release-notes/SKILL.md')).not.toContainText('  - Read\n');
  });

  test('removes a tool while the skill runs by unchecking it', async ({ page }) => {
    await openExperiment(page, path);

    const removal = page.getByRole('group', {
      name: 'Checked tools stay available while the skill runs.',
    });
    const write = removal.getByRole('checkbox', { name: /^Write\b/ });
    await expect(write).toBeChecked();
    await expect(preview(page, 'release-notes/SKILL.md')).not.toContainText('disallowed-tools');

    await write.uncheck();
    await expect(preview(page, 'release-notes/SKILL.md')).toContainText(
      'disallowed-tools:\n  - Write\n',
    );

    await write.check();
    await expect(preview(page, 'release-notes/SKILL.md')).not.toContainText('disallowed-tools');
  });

  test('keeps EndConversation, which disallowed-tools can’t remove', async ({ page }) => {
    await openExperiment(page, path);

    const removal = page.getByRole('group', {
      name: 'Checked tools stay available while the skill runs.',
    });
    await removal.getByText('More tools').click();

    const end = removal.getByRole('checkbox', { name: /^EndConversation\b/ });
    await expect(end).toBeChecked();
    await expect(end).toBeDisabled();
    await expect(removal).toContainText('can’t remove');
  });

  test('says Codex ignores allowed-tools and edits tool dependencies as rows', async ({ page }) => {
    await openExperiment(page, path);
    await chooseTarget(page, 'codex');

    const tools = page.locator('details[data-group="tools"]');
    await expect(tools).toContainText(
      'Codex reads only name, description, and metadata.short-description from SKILL.md',
    );
    await expect(preview(page, 'release-notes/SKILL.md')).toContainText('allowed-tools:');

    await page.getByRole('button', { name: 'Add a tool dependency' }).click();
    await page.locator('#skill-dependencies-tools-0-type').fill('mcp');
    await expect(tools).toContainText('Tool 1 needs a value.');
    await expect(page.locator('#skill-dependencies-tools-0-value')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await page.locator('#skill-dependencies-tools-0-value').fill('docs');
    await page.locator('#skill-dependencies-tools-0-url').fill('https://example.com/mcp');
    await expect(preview(page, 'release-notes/agents/openai.yaml')).toHaveText(
      'dependencies:\n  tools:\n    - type: mcp\n      value: docs\n      url: https://example.com/mcp\n',
    );
    await expect(verdict(page)).toHaveText('Ready for Codex');

    await page.getByRole('button', { name: 'Remove tool 1' }).click();
    await expect(page.getByTestId('export-file')).toHaveCount(1);
  });
});

test('writes agents/openai.yaml for Codex once one of its options is set', async ({ page }) => {
  await openExperiment(page, path);
  await chooseTarget(page, 'codex');

  await expect(page.getByTestId('export-file')).toHaveCount(1);
  await page.locator('#skill-policy-allow_implicit_invocation').selectOption('false');

  await expect(preview(page, 'release-notes/agents/openai.yaml')).toHaveText(
    'policy:\n  allow_implicit_invocation: false\n',
  );

  await chooseTarget(page, 'claude');
  await expect(page.getByTestId('export-file')).toHaveCount(1);
  await expect(page.getByTestId('not-written')).toContainText('agents/openai.yaml');
});

test.describe('loading from disk', () => {
  test('reads a Codex skill folder and switches to Codex', async ({ page }) => {
    await openExperiment(page, path);
    await chooseFolder(page, `${fixtures}pdf-forms`);

    await expect(dropZone(page)).toContainText(
      'Loaded pdf-forms/SKILL.md and pdf-forms/agents/openai.yaml for Codex.',
    );
    await expect(page.getByText('1 other file in the folder isn’t edited here.')).toBeVisible();
    await expect(page.locator('input[name="skill-target"][value="codex"]')).toBeChecked();
    await expect(page.locator('#skill-name')).toHaveValue('pdf-forms');
    await expect(page.locator('#skill-directory')).toHaveValue('pdf-forms');
    await expect(page.locator('#skill-metadata-short-description')).toHaveValue('Fill PDF forms');
    await expect(page.locator('#skill-policy-allow_implicit_invocation')).toHaveValue('false');

    await page.locator('details[data-group="interface"] summary').click();
    await expect(page.locator('#skill-interface-display_name')).toHaveValue('PDF forms');

    // Unchanged files export exactly as they were read.
    await expect(preview(page, 'pdf-forms/agents/openai.yaml')).toHaveText(
      readFileSync(`${fixtures}pdf-forms/agents/openai.yaml`, 'utf8'),
    );
    await expect(preview(page, 'pdf-forms/SKILL.md')).toHaveText(
      readFileSync(`${fixtures}pdf-forms/SKILL.md`, 'utf8'),
    );
    await expect(verdict(page)).toHaveText('Ready for Codex');
    await expect(page.getByTestId('verdict-steps')).toContainText(
      'save SKILL.md and agents/openai.yaml together in .agents/skills/pdf-forms/',
    );
  });

  test('reads a Claude Code SKILL.md and keeps a key neither tool reads', async ({ page }) => {
    await openExperiment(page, path);
    await chooseTarget(page, 'codex');
    await chooseFile(page, `${fixtures}format-sql/SKILL.md`);

    await expect(dropZone(page)).toContainText('Loaded SKILL.md for Claude Code.');
    await expect(page.locator('input[name="skill-target"][value="claude"]')).toBeChecked();
    await expect(page.locator('#skill-name')).toHaveValue('format-sql');
    await expect(page.getByText('Folded disallowedTools, an undocumented alias')).toBeVisible();
    await expect(page.getByTestId('kept-keys')).toContainText('x-owner');
    await expect(preview(page, 'format-sql/SKILL.md')).toContainText('x-owner: data-platform');
    await expect(preview(page, 'format-sql/SKILL.md')).toContainText('disallowed-tools: WebFetch');
    await expect(preview(page, 'format-sql/SKILL.md')).not.toContainText('disallowedTools');
    await expect(
      page
        .getByRole('group', { name: 'Checked tools stay available while the skill runs.' })
        .getByRole('checkbox', { name: /^WebFetch\b/ }),
    ).not.toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
    await expect(page.getByTestId('verdict-issues')).toContainText('x-owner');
  });

  test('undoing a load that switched the tool switches it back, and redo switches it again', async ({
    page,
  }) => {
    await openExperiment(page, path);
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    const redo = page.getByRole('button', { name: 'Redo', exact: true });
    const claude = page.locator('input[name="skill-target"][value="claude"]');
    const codex = page.locator('input[name="skill-target"][value="codex"]');

    await chooseFolder(page, `${fixtures}pdf-forms`);
    await expect(codex).toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Codex');

    // The sample comes back with the tool it was written for, not the one the load chose.
    await undo.click();
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(claude).toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
    await expect(page.getByTestId('verdict-steps')).toContainText(
      'save it as .claude/skills/release-notes/SKILL.md',
    );
    await expect(preview(page, 'release-notes/SKILL.md')).toBeVisible();

    await redo.click();
    await expect(page.locator('#skill-name')).toHaveValue('pdf-forms');
    await expect(codex).toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Codex');
  });

  test('undoing a load that moved from Codex to Claude Code goes back to Codex', async ({
    page,
  }) => {
    await openExperiment(page, path);
    await chooseTarget(page, 'codex');
    await chooseFile(page, `${fixtures}format-sql/SKILL.md`);
    await expect(page.locator('input[name="skill-target"][value="claude"]')).toBeChecked();
    await expect(page.locator('#skill-name')).toHaveValue('format-sql');

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(page.locator('input[name="skill-target"][value="codex"]')).toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Codex');
  });

  test('reports a SKILL.md that doesn’t parse and keeps the current skill', async ({ page }) => {
    await openExperiment(page, path);
    await chooseFile(page, `${fixtures}broken/SKILL.md`);

    await expect(page.getByTestId('drop-error')).toContainText('valid YAML');
    await expect(page.getByTestId('drop-error')).toContainText('Nothing was changed.');
    await expect(page.getByTestId('paste-error')).toHaveCount(0);
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
  });
});

test('downloads SKILL.md with the previewed text', async ({ page }) => {
  await openExperiment(page, path);
  await page
    .locator('#skill-description')
    .fill('Drafts release notes from recent commits. Use when preparing a release.');
  const expected = 'description: Drafts release notes from recent commits. Use when preparing';
  await expect(preview(page, 'release-notes/SKILL.md')).toContainText(expected);

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download SKILL.md' }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe('SKILL.md');
  const text = readFileSync(await download.path(), 'utf8');
  expect(text).toContain(expected);
  expect(text.startsWith('---\nname: release-notes\n')).toBe(true);
  await expect(preview(page, 'release-notes/SKILL.md')).toHaveText(text);
});

test.describe('at phone width', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`never scrolls sideways, every group open, in ${colorScheme} mode`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.emulateMedia({ colorScheme });
      await openExperiment(page, path);

      for (const target of ['claude', 'codex'] as const) {
        await chooseTarget(page, target);
        // Each click opens a group and drops it from this list, so always take the first.
        const closed = page.locator('details:not([open]) > summary');
        while ((await closed.count()) > 0) await closed.first().click();
        await expect(page.locator('details:not([open])')).toHaveCount(0);

        expect(await horizontalOverflow(page)).toBe(0);
      }
    });
  }

  test('wraps a long name in the fields, the verdict, and the preview', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openExperiment(page, path);

    const long = 'x'.repeat(150);
    await page.locator('#skill-name').fill(`release-${long}`);
    await page.locator('#skill-directory').fill(`folder-${long}`);

    await expect(verdict(page)).toContainText('to fix');
    await expect(page.getByTestId('verdict-issues')).toContainText(`folder-${long}`);
    await expect(preview(page, `folder-${long}/SKILL.md`)).toContainText(`name: release-${long}`);

    expect(await horizontalOverflow(page)).toBe(0);
  });
});

test.describe('as WebMCP tools', () => {
  type Answer = {
    ok?: boolean;
    error?: string;
    verdict: { headline: string };
    files: { path: string; text: string }[];
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, path);
    await expect.poll(async () => (await listTools(page)).length).toBe(16);
  };

  test('an agent sets a field and the page shows the verdict and the file', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'skill_editor_set_field', {
      key: 'name',
      value: 'Release Notes',
    });

    expect(result.verdict.headline).toBe('1 error to fix');
    await expect(page.locator('#skill-name')).toHaveValue('Release Notes');
    await expect(verdict(page)).toHaveText('1 error to fix');
    await expect(preview(page, 'Release Notes/SKILL.md')).toContainText('name: Release Notes');
  });

  test('an agent switches to Codex and loads a skill from text', async ({ page }) => {
    await openWithTools(page);

    await callTool<Answer>(page, 'skill_editor_set_target', { target: 'codex' });
    await expect(page.locator('input[name="skill-target"][value="codex"]')).toBeChecked();

    const loaded = await callTool<Answer>(page, 'skill_editor_load_skill_files', {
      files: [
        {
          path: 'format-sql/SKILL.md',
          contents: readFileSync(`${fixtures}format-sql/SKILL.md`, 'utf8'),
        },
      ],
    });

    expect(loaded.files[0]?.path).toBe('format-sql/SKILL.md');
    await expect(page.locator('#skill-name')).toHaveValue('format-sql');
    await expect(page.locator('input[name="skill-target"][value="claude"]')).toBeChecked();
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
  });

  test('an agent pastes a skill, undoes it, and reads the verdict’s next steps', async ({
    page,
  }) => {
    await openWithTools(page);

    const pasted = await callTool<Answer & { verdict: { tone: string; steps: string[] } }>(
      page,
      'skill_editor_paste_skill',
      { text: readFileSync(`${fixtures}format-sql/SKILL.md`, 'utf8') },
    );
    expect(pasted.verdict.steps.length).toBeGreaterThan(0);
    await expect(page.locator('#skill-name')).toHaveValue('format-sql');

    await callTool<Answer>(page, 'skill_editor_undo_edit', {});
    await expect(page.locator('#skill-name')).toHaveValue('release-notes');
  });

  test('an agent that sends a bad choice is told why, and nothing changes', async ({ page }) => {
    await openWithTools(page);

    const answer = await callTool<Answer>(page, 'skill_editor_set_field', {
      key: 'interface.display_name',
      value: 'Release notes',
    });

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('set_target');
    await expect(verdict(page)).toHaveText('Ready for Claude Code');
  });
});

test('the example scopes sit apart from each other', async ({ page }) => {
  await openExperiment(page, path);

  const examples = page.getByRole('list', { name: 'Example scopes' }).getByRole('button');
  await expect(examples).toHaveCount(3);
  const boxes = [];
  for (let index = 0; index < 3; index += 1) {
    const box = await examples.nth(index).boundingBox();
    if (!box) throw new Error('An example has no box.');
    boxes.push(box);
  }
  for (let index = 1; index < boxes.length; index += 1) {
    const sameRow = Math.abs(boxes[index].y - boxes[index - 1].y) < 4;
    if (sameRow) {
      expect(boxes[index].x - (boxes[index - 1].x + boxes[index - 1].width)).toBeGreaterThanOrEqual(
        12,
      );
    }
    expect(boxes[index].height).toBeGreaterThanOrEqual(24);
  }
});
