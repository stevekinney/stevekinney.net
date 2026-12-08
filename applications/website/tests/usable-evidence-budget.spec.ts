import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

// The fixtures are synthetic. The print-mode readout's first table is real
// `claude -p "/context"` output; the tables after it stand in for the ones
// that break rows down. The interactive readout sums to 190K against 810K free.
const readFixture = (name: string): string =>
  readFileSync(
    fileURLToPath(new URL(`./fixtures/usable-evidence-budget/${name}`, import.meta.url)),
    'utf8',
  );

const budgetPath = '/experiments/usable-evidence-budget';

const bar = (page: Page, name: string): Locator =>
  page.locator(`[data-testid="budget-bar"][data-name="${name}"]`);

const free = (page: Page, name: string): Locator => bar(page, name).getByTestId('bar-free');

const pasteReadout = async (page: Page, contents: string): Promise<void> => {
  const box = page.getByRole('textbox', { name: /Paste what \/context prints/ });

  await expect(box).toBeEnabled();
  await box.fill(contents);
};

const answer = (page: Page): Locator =>
  page.getByRole('region', { name: 'What your setup leaves free' });

/** The live region under the starting-point buttons, where the page says what the last choice did. */
const startingStatus = (page: Page): Locator =>
  page
    .getByRole('group', { name: 'Starting point for the readout' })
    .locator('..')
    .getByRole('status');

const presetFigures = [
  ['Lean CLI session', '810K'],
  ['MCP-heavy, tool search off', '603K'],
  ['…the same, with tool search on', '775K'],
  ['Deep into a long session', '173K'],
  ['A 200K window', '24K'],
] as const;

test('responds with 200, its title, and one headline', async ({ page }) => {
  const response = await page.goto(budgetPath);

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Where Your Context Window Goes/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Where your context window goes before you’ve said anything',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows every preset’s bar and the tool-search headline', async ({ page }) => {
    await page.goto(budgetPath);

    for (const [name, figure] of presetFigures) {
      await expect(free(page, name)).toContainText(`${figure} free`);
    }
    await expect(page.getByTestId('headline')).toContainText('from 603K free to 775K');
    await expect(page.getByRole('textbox', { name: /Paste what \/context prints/ })).toBeDisabled();
  });
});

test('every preset shows its bar, free figure, and note on load', async ({ page }) => {
  await openExperiment(page, budgetPath);

  await expect(page.getByTestId('budget-bar')).toHaveCount(presetFigures.length);
  for (const [name, figure] of presetFigures) {
    await expect(free(page, name)).toContainText(`${figure} free`);
  }

  const mcp = bar(page, 'MCP-heavy, tool search off');
  await expect(mcp.locator('[data-segment="tools"]')).toHaveAttribute('data-tokens', '180000');
  await expect(mcp.getByRole('img')).toHaveAttribute('aria-label', /Tools and MCP 180K/);
  await expect(bar(page, '…the same, with tool search on')).toContainText(
    'Returns 172K tokens, or 17% of the window',
  );
});

test('pasting the interactive readout adds a Yours bar', async ({ page }) => {
  await openExperiment(page, budgetPath);
  await pasteReadout(page, readFixture('context-interactive.txt'));

  const yours = bar(page, 'Yours');
  // 1M minus 25.5K instructions, 12.5K tools, 40K history, 112K margin, and 32K assumed for the reply.
  await expect(free(page, 'Yours')).toContainText('778K free of 1M');
  await expect(yours).toContainText('The readout itself says 810K free.');
  await expect(yours.getByTestId('bar-segment-text').first()).toContainText('Instructions 25.5K');
  await expect(page.getByTestId('verdict')).toContainText('778K of 1M tokens free');
  await expect(page.getByTestId('readout-margin-missing')).toHaveCount(0);
  await expect(yours.locator('[data-segment="instructions"]')).toHaveAttribute(
    'data-tokens',
    '25500',
  );
});

test('the paste box comes first, and Yours is the first bar once there is a paste', async ({
  page,
}) => {
  await openExperiment(page, budgetPath);
  await pasteReadout(page, readFixture('context-interactive.txt'));

  const boxBeforeBars = await page
    .getByRole('textbox', { name: /Paste what \/context prints/ })
    .evaluate(
      (box) =>
        !!(
          box.compareDocumentPosition(document.querySelector('[data-testid="budget-bar"]')!) &
          Node.DOCUMENT_POSITION_FOLLOWING
        ),
    );

  expect(boxBeforeBars).toBe(true);
  await expect(page.getByTestId('budget-bar').first()).toHaveAttribute('data-name', 'Yours');
  await expect(page.getByTestId('budget-bar')).toHaveCount(presetFigures.length + 1);
});

test('there is no answer until something is pasted, then it states the result and what to do next', async ({
  page,
}) => {
  await openExperiment(page, budgetPath);
  // The box already asks for the paste, so an answer panel repeating it would be filler.
  await expect(page.getByTestId('verdict')).toHaveCount(0);

  await pasteReadout(page, readFixture('context-interactive.txt'));
  await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');
  await expect(answer(page)).toContainText('The readout itself says 810K free');
  await expect(answer(page)).toContainText('The largest row is Messages at 40K');
  await expect(page.getByTestId('verdict-steps')).toContainText('Nothing stands out');
  await expect(page.getByTestId('verdict-steps')).not.toContainText('tool search');
});

test('an MCP tools row earns a tool-search step with its own figures', async ({ page }) => {
  await openExperiment(page, budgetPath);

  await pasteReadout(
    page,
    'claude-opus-5 · 150k/1000k tokens (15%)\n⛁ System prompt: 18k tokens\n⛁ MCP tools: 90k tokens\n⛁ Messages: 40k tokens\n⛝ Autocompact buffer: 112k tokens',
  );

  const steps = page.getByTestId('verdict-steps');
  await expect(steps).toContainText('MCP tools hold 90K');
  await expect(steps).toContainText('about 82K');
});

test('Load the sample fills the box and adds a Yours bar, and Start blank removes it', async ({
  page,
}) => {
  await openExperiment(page, budgetPath);
  const group = page.getByRole('group', { name: 'Starting point for the readout' });

  await group.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.getByRole('textbox', { name: /Paste what \/context prints/ })).toHaveValue(
    /MCP tools: 90k tokens/,
  );
  await expect(page.getByText('Loaded the sample readout.')).toBeVisible();
  await expect(page.getByTestId('budget-bar').first()).toHaveAttribute('data-name', 'Yours');
  await expect(page.getByTestId('verdict-steps')).toContainText('MCP tools hold 90K');

  await group.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.getByRole('textbox', { name: /Paste what \/context prints/ })).toHaveValue('');
  await expect(bar(page, 'Yours')).toHaveCount(0);
  await expect(page.getByText('Started a blank readout.')).toBeVisible();
  await expect(page.getByTestId('verdict')).toHaveCount(0);
});

test('the starting-point message goes away once the box no longer holds what it described', async ({
  page,
}) => {
  await openExperiment(page, budgetPath);
  const group = page.getByRole('group', { name: 'Starting point for the readout' });
  const box = page.getByRole('textbox', { name: /Paste what \/context prints/ });
  const status = startingStatus(page);

  await group.getByRole('button', { name: 'Load the sample' }).click();
  await expect(status).toHaveText('Loaded the sample readout.');

  // Replacing the sample with the reader's own paste makes "Loaded the sample" untrue.
  await box.fill(readFixture('context-interactive.txt'));
  await expect(bar(page, 'Yours')).toHaveCount(1);
  await expect(status).toHaveText('');

  // Typing into a blank start does the same.
  await group.getByRole('button', { name: 'Start blank' }).click();
  await expect(status).toHaveText('Started a blank readout.');
  await box.pressSequentially('x');
  await expect(status).toHaveText('');
});

test('print mode leaves the deferred row out, and unknown rows are listed', async ({ page }) => {
  await openExperiment(page, budgetPath);

  await pasteReadout(page, readFixture('context-print-mode.md'));
  await expect(page.getByTestId('readout-deferred')).toContainText('System tools (20.5K)');
  await expect(bar(page, 'Yours').locator('[data-segment="tools"]')).toHaveAttribute(
    'data-tokens',
    '14600',
  );

  await pasteReadout(page, readFixture('context-unrecognized.txt'));
  await expect(page.getByTestId('readout-unrecognized')).toContainText('Plugin listing (4K)');
});

test('text that isn’t a readout, or has no header, says so and adds no bar', async ({ page }) => {
  await openExperiment(page, budgetPath);

  await pasteReadout(page, 'hello world');
  await expect(answer(page)).toContainText('No category rows found');
  await expect(bar(page, 'Yours')).toHaveCount(0);

  await pasteReadout(page, 'System prompt: 18k tokens\nMessages: 40k tokens');
  await expect(answer(page)).toContainText('no header line');
  await expect(bar(page, 'Yours')).toHaveCount(0);
});

test('the result region exists before a paste, and a missing compaction buffer row is called out', async ({
  page,
}) => {
  await openExperiment(page, budgetPath);
  await expect(page.getByTestId('readout-result')).toBeAttached();

  await pasteReadout(page, 'claude-opus-5 · 60k/1000k tokens (6%)\n⛁ Messages: 40k tokens');
  await expect(page.getByTestId('readout-margin-missing')).toContainText(
    'No compaction buffer row found',
  );
});

test('the legend defines each segment in visible text', async ({ page }) => {
  await openExperiment(page, budgetPath);

  await expect(page.getByText('Room held back for the reply itself.')).toBeVisible();
});

test('the notes lead with tool search', async ({ page }) => {
  await openExperiment(page, budgetPath);

  const notes = page.getByRole('region', { name: 'Which of these you can actually move' });
  await expect(notes.getByRole('listitem').first()).toContainText('turn tool search on');
});

test.describe('as WebMCP tools', () => {
  type Answer = { readout: { status: string; yours: { free: number } | null } };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, budgetPath);
    await expect.poll(async () => (await listTools(page)).length).toBe(4);
  };

  test('an agent pastes a readout and the page adds the Yours bar', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'usable_evidence_budget_set_readout', {
      text: readFixture('context-interactive.txt'),
    });

    expect(result.readout.yours?.free).toBe(778_000);
    await expect(free(page, 'Yours')).toContainText('778K free of 1M');
    await expect(page.getByTestId('verdict')).toContainText('778K of 1M tokens free');
  });

  test('an agent clears the readout and the Yours bar goes away', async ({ page }) => {
    await openWithTools(page);

    await callTool(page, 'usable_evidence_budget_set_readout', {
      text: readFixture('context-interactive.txt'),
    });
    await expect(bar(page, 'Yours')).toHaveCount(1);

    await callTool(page, 'usable_evidence_budget_clear_readout');

    await expect(bar(page, 'Yours')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: /Paste what \/context prints/ })).toHaveValue(
      '',
    );
  });

  test('an agent that replaces the readout takes down the message about the old one', async ({
    page,
  }) => {
    await openWithTools(page);
    const status = startingStatus(page);

    await page
      .getByRole('group', { name: 'Starting point for the readout' })
      .getByRole('button', { name: 'Load the sample' })
      .click();
    await expect(status).toHaveText('Loaded the sample readout.');

    await callTool(page, 'usable_evidence_budget_set_readout', {
      text: readFixture('context-interactive.txt'),
    });

    await expect(bar(page, 'Yours')).toHaveCount(1);
    await expect(status).toHaveText('');
  });

  test('an agent loads the sample and reads the same verdict the page shows', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<{ verdict: { headline: string; steps: string[] } }>(
      page,
      'usable_evidence_budget_load_sample_readout',
    );

    await expect(page.getByTestId('verdict')).toHaveText(result.verdict.headline);
    await expect(page.getByTestId('verdict-steps').getByRole('listitem').first()).toHaveText(
      result.verdict.steps[0] ?? '',
    );
  });

  test('an empty readout is refused and changes nothing', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<{ ok: boolean }>(page, 'usable_evidence_budget_set_readout', {
      text: '',
    });

    expect(result.ok).toBe(false);
    await expect(bar(page, 'Yours')).toHaveCount(0);
  });
});
