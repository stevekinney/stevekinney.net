import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { expectAlignedVerdictPanel } from './helpers/verdict-panel';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

const path = '/experiments/delegation-economics';

const sessionFixture = fileURLToPath(
  new URL('./fixtures/delegation-economics/session.jsonl', import.meta.url),
);

const verdict = (page: Page): Locator => page.getByTestId('verdict');
const panel = (page: Page): Locator => page.getByRole('region', { name: 'Should you fan out?' });
const DEFAULT_HEADLINE = 'Faster, but not worth the cost: 1.33× faster for 1.53× the cost.';
const chart = (page: Page): Locator => page.getByTestId('speedup-chart');
const field = (page: Page, id: string): Locator => page.locator(`#${id}`);

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('answers on load with the speedup, the cost, and the chart', async ({ page }) => {
  await openExperiment(page, path);

  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(
    'How much faster is fanning out?',
  );
  await expect(verdict(page)).toHaveText(DEFAULT_HEADLINE);
  await expect(panel(page)).toContainText('With 4 workers, 45 min instead of 60.');
  await expect(panel(page)).toContainText('$1.38 (608K tokens) fanned out against $0.90 (370K)');
  await expect(chart(page)).toBeVisible();
  await expect(page.getByTestId('ceiling-label')).toHaveText('never faster than 2.5×');
});

test('leads with a verdict in plain words, and the next steps', async ({ page }) => {
  await openExperiment(page, path);

  await expect(verdict(page)).toHaveText(DEFAULT_HEADLINE);
  // A recommendation is not a warning: the panel carries no tone, so no warning icon or color.
  await expect(panel(page)).toHaveAttribute('data-verdict-tone', 'neutral');
  await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
  await expect(panel(page)).toContainText('uncached list prices');
  await expect(page.getByTestId('verdict-steps')).toContainText('shared context, read 4 times');

  await page
    .getByRole('group', { name: 'Presets' })
    .getByRole('button', { name: /Ten independent files/ })
    .click();
  await expect(verdict(page)).toContainText('Worth fanning out');

  await field(page, 'workers').fill('1');
  await expect(verdict(page)).toHaveText('One worker is just the solo session.');
});

test('Load the sample puts every input back, and says so', async ({ page }) => {
  await openExperiment(page, path);

  await field(page, 'workers').fill('9');
  await expect(panel(page)).toContainText('With 9 workers,');

  await page
    .getByRole('group', { name: 'Starting point for the scenario' })
    .getByRole('button', { name: 'Load the sample' })
    .click();

  await expect(verdict(page)).toHaveText(DEFAULT_HEADLINE);
  await expect(field(page, 'workers')).toHaveValue('4');
  await expect(page.getByText('Loaded the sample scenario.')).toBeVisible();
});

test('a dropped session fills the minutes and the output, and keeps the rest', async ({ page }) => {
  await openExperiment(page, path);

  await page.locator('input[type="file"]:not([webkitdirectory])').setInputFiles(sessionFixture);

  // Four lines four minutes apart are 12 active minutes. 40K output over 4 workers is 10K each.
  await expect(field(page, 'solo-minutes')).toHaveValue('12');
  await expect(
    page.getByText(/Read 1 session: 12 active minutes and 40K output tokens/),
  ).toBeVisible();
  await expect(field(page, 'serial-fraction')).toHaveValue('40%');
  await page.getByText('Assumptions', { exact: true }).click();
  await expect(field(page, 'output-tokens')).toHaveValue('10K');
  await expect(verdict(page)).not.toHaveText(DEFAULT_HEADLINE);
});

test('a dropped file that is not a session changes nothing and says why', async ({ page }) => {
  await openExperiment(page, path);

  await page.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: 'notes.jsonl',
    mimeType: 'application/jsonl',
    buffer: Buffer.from('{"hello":"world"}\n'),
  });

  await expect(page.getByText(/didn’t look like Claude Code or Codex sessions/)).toBeVisible();
  await expect(field(page, 'solo-minutes')).toHaveValue('60');
});

test('shows five inputs, with the rest under Assumptions', async ({ page }) => {
  await openExperiment(page, path);

  for (const name of [
    'Task minutes in one session',
    'Serial share',
    'Workers',
    'Integration minutes per worker',
    'Shared context every worker reads',
  ]) {
    await expect(page.getByRole('textbox', { name, exact: true })).toBeVisible();
  }
  await expect(field(page, 'spawn-tokens')).toBeHidden();
  await page.getByText('Assumptions', { exact: true }).click();
  await expect(field(page, 'spawn-tokens')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Worker model' })).toHaveValue(
    'claude-sonnet-5-5',
  );

  await field(page, 'workers').fill('1');
  await expect(panel(page).getByRole('status')).toContainText(
    'One worker is just the solo session.',
  );

  await field(page, 'workers').fill('abc');
  await expect(page.getByRole('alert')).toBeVisible();
});

test('Four reviewers, one monorepo costs three times as much for 1.5×', async ({ page }) => {
  await openExperiment(page, path);
  await page
    .getByRole('group', { name: 'Presets' })
    .getByRole('button', { name: /Four reviewers/ })
    .click();

  await expect(verdict(page)).toContainText('1.52× faster for 3.02× the cost');
  await expect(page.getByTestId('verdict-steps')).toContainText('200K of shared context');
});

test('the chart reads each worker count from the keyboard, and Enter sets it', async ({ page }) => {
  await openExperiment(page, path);

  await chart(page).focus();
  const tooltip = page.getByTestId('chart-tooltip');
  await expect(tooltip).toContainText('4 workers');
  await expect(tooltip).toContainText('$1.38');

  await page.keyboard.press('ArrowRight');
  await expect(tooltip).toContainText('5 workers');
  await page.keyboard.press('Enter');
  await expect(field(page, 'workers')).toHaveValue('5');
  await expect(panel(page)).toContainText('With 5 workers,');
});

test('passing each item along finishes in 11 minutes instead of 20', async ({ page }) => {
  await openExperiment(page, path);

  const result = page.getByTestId('handoff-result');
  await expect(result).toHaveAttribute('role', 'status');
  await expect(result).toContainText('Finishes in 20 minutes.');
  await page.getByRole('button', { name: 'Pass each item along' }).click();
  await expect(result).toContainText('Finishes in 11 minutes.');
  await expect(page.getByTestId('pipeline-gantt')).toHaveAttribute('data-handoff', 'pipeline');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits 360 pixels in ${colorScheme} mode with the chart tooltip open`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openExperiment(page, path);

    await chart(page).scrollIntoViewIfNeeded();
    const box = (await chart(page).boundingBox())!;
    const tooltip = page.getByTestId('chart-tooltip');

    for (const fraction of [0.02, 0.5, 0.98]) {
      await page.mouse.move(box.x + box.width * fraction, box.y + 120);
      await expect(tooltip).toBeVisible();
      const placed = (await tooltip.boundingBox())!;
      expect(placed.x).toBeGreaterThanOrEqual(0);
      expect(placed.x + placed.width).toBeLessThanOrEqual(360);
    }

    await page.mouse.move(0, 0);
    await chart(page).focus();
    await page.keyboard.press('End');
    await expect(tooltip).toContainText('32 workers');
    expect(await horizontalOverflow(page)).toBe(0);
  });
}

test.describe('as WebMCP tools', () => {
  type Answer = {
    answer: { headline: string; workers: number };
    handoff: { minutes: number };
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, path);
    await expect.poll(async () => (await listTools(page)).length).toBe(6);
  };

  test('an agent chooses a preset and the page shows its answer', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'delegation_economics_choose_preset', {
      preset: 'four-reviewers',
    });

    expect(result.answer.headline).toBe('4 workers: 1.52× faster, 3.02× the cost');
    await expect(verdict(page)).toContainText('1.52× faster for 3.02× the cost');
  });

  test('an agent reads the verdict and loads the sample', async ({ page }) => {
    await openWithTools(page);

    const read = await callTool<{ verdict: { headline: string; tone: string; steps: string[] } }>(
      page,
      'delegation_economics_get_scenario',
    );

    expect(read.verdict.headline).toBe(
      'Faster, but not worth the cost: 1.33× faster for 1.53× the cost.',
    );
    await expect(verdict(page)).toHaveText(read.verdict.headline);

    await callTool(page, 'delegation_economics_set_inputs', { workers: 9 });
    await callTool(page, 'delegation_economics_load_sample');
    await expect(verdict(page)).toHaveText(DEFAULT_HEADLINE);
  });

  test('an agent sets the workers and the handoff, and the page follows', async ({ page }) => {
    await openWithTools(page);

    await callTool<Answer>(page, 'delegation_economics_set_inputs', { workers: 1 });
    await expect(verdict(page)).toHaveText('One worker is just the solo session.');

    const result = await callTool<Answer>(page, 'delegation_economics_set_handoff', {
      style: 'pipeline',
    });

    expect(result.handoff.minutes).toBe(11);
    await expect(page.getByTestId('handoff-result')).toContainText('Finishes in 11 minutes.');
  });

  test('an agent that types text the box rejects is told why, and nothing changes', async ({
    page,
  }) => {
    await openWithTools(page);

    const result = await callTool<{ ok: boolean; error: string }>(
      page,
      'delegation_economics_enter_field_text',
      { field: 'workers', text: 'abc' },
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain('workers');
    await expect(verdict(page)).toHaveText(DEFAULT_HEADLINE);
  });
});

for (const width of [1280, 375]) {
  test(`the answer panel keeps one text edge and the introduction's width at ${width} pixels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openExperiment(page, path);

    await expectAlignedVerdictPanel(page, 'Should you fan out?');
  });
}
