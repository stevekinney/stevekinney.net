import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools, toolRefusals } from './helpers/web-mcp';

const path = '/experiments/measurement-noise';

const design = (page: Page, name: string) =>
  page.getByRole('group', { name: 'How the tasks were run' }).getByRole('button', { name });

test('shows the unpaired verdict, its interval, and the task count on load', async ({ page }) => {
  await openExperiment(page, path);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Is the difference real, or just noise?' }),
  ).toBeVisible();

  await expect(page.getByTestId('verdict-result')).toHaveAttribute('data-verdict', 'cant-tell');
  await expect(page.getByTestId('verdict')).toHaveText('Can’t tell yet whether B is faster.');
  // A statistic is not a fault, so the panel carries no warning tone.
  await expect(page.getByRole('region', { name: 'Answer for the example' })).toHaveAttribute(
    'data-verdict-tone',
    'neutral',
  );
  await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Answer for the example' })).toContainText(
    'The data is consistent with anything from B being 13.6 minutes slower to 27.6 minutes faster per task.',
  );
  await expect(page.getByTestId('verdict-interval')).toHaveText(
    'A − B: 7.0 minutes, 95% interval [−13.6, 27.6].',
  );
  await expect(page.getByTestId('verdict-steps')).toContainText(
    'With 5 timings for A and 5 for B, the interval still includes no difference. Time more tasks if the range covers changes that matter to you.',
  );
  await expect(page.getByTestId('verdict-steps')).toContainText('time each task both ways');
  await expect(page.getByTestId('dot-plot')).toBeVisible();
  await expect(
    page.getByText('A is your usual way of working and B is the new one.'),
  ).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'A (usual) minutes' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'B (new) minutes' })).toBeVisible();
});

test('pairing the same five tasks makes the difference distinguishable', async ({ page }) => {
  await openExperiment(page, path);

  await design(page, 'Same tasks, done both ways').click();

  const verdict = page.getByTestId('verdict-result');
  await expect(verdict).toHaveAttribute('data-verdict', 'distinguishable');
  await expect(page.getByTestId('verdict')).toHaveText(
    'B is 3.83–10.17 minutes faster per task than A.',
  );
  await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
  await expect(page.getByTestId('verdict-steps')).not.toContainText('tasks per condition');
  await expect(page.getByTestId('dot-plot-caption')).toContainText(
    '5 of 5 tasks were quicker under B.',
  );

  await design(page, 'Different tasks').click();
  await expect(verdict).toHaveAttribute('data-verdict', 'cant-tell');
});

test('typing your own numbers gives a verdict, paired or not', async ({ page }) => {
  await openExperiment(page, path);

  await expect(page.getByTestId('your-verdict-empty')).toBeVisible();

  await page.getByRole('button', { name: 'Same tasks, done both ways' }).click();

  const times = [
    ['40', '35'],
    ['55', '46'],
    ['30', '26'],
    ['70', '60'],
    ['45', '38'],
  ];
  for (const [index, [a, b]] of times.entries()) {
    await page.getByRole('textbox', { name: `A minutes, task ${index + 1}`, exact: true }).fill(a);
    await page.getByRole('textbox', { name: `B minutes, task ${index + 1}`, exact: true }).fill(b);
  }

  const yours = page.getByTestId('your-verdict-result');
  await expect(page.getByTestId('your-verdict')).toHaveText(
    'B is 3.83–10.17 minutes faster per task than A.',
  );

  await page.getByRole('button', { name: 'Different tasks' }).click();
  await expect(yours).toHaveAttribute('data-verdict', 'cant-tell');

  await page.getByRole('button', { name: 'Add a task' }).click();
  const sixth = page.getByRole('textbox', { name: 'A minutes, task 6', exact: true });
  await expect(sixth).toBeVisible();
  await expect(sixth).toBeFocused();
});

test('says which typed rows the verdict leaves out', async ({ page }) => {
  await openExperiment(page, path);
  await design(page, 'Same tasks, done both ways').click();

  const cell = (side: 'A' | 'B', task: number) =>
    page.getByRole('textbox', { name: `${side} minutes, task ${task}`, exact: true });

  await cell('A', 1).fill('40');
  await cell('B', 1).fill('35');
  await cell('A', 2).fill('55');
  await cell('B', 2).fill('46');
  await cell('A', 3).fill('30');

  const summary = page.getByTestId('your-rows-summary');
  await expect(summary).toHaveText('Using 2 of 3 tasks.');
  await expect(page.getByText('Task 3: missing B, so this task is left out.')).toBeVisible();

  await cell('B', 3).fill('abc');
  const note = page.getByText('Task 3: B needs a number of minutes');
  await expect(note).toBeVisible();
  await expect(cell('B', 3)).toHaveAttribute('aria-describedby', 'row-note-2');
});

test('two identical differences are not called distinguishable', async ({ page }) => {
  await openExperiment(page, path);
  await design(page, 'Same tasks, done both ways').click();

  await page.getByRole('textbox', { name: 'A minutes, task 1', exact: true }).fill('40');
  await page.getByRole('textbox', { name: 'B minutes, task 1', exact: true }).fill('35');
  await page.getByRole('textbox', { name: 'A minutes, task 2', exact: true }).fill('30');
  await page.getByRole('textbox', { name: 'B minutes, task 2', exact: true }).fill('25');

  await expect(page.getByTestId('your-verdict-result')).toHaveAttribute(
    'data-verdict',
    'cant-tell',
  );
});

test('loads the sample, starts blank, and says which it did', async ({ page }) => {
  await openExperiment(page, path);

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.getByText('Loaded the sample grid.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'A minutes, task 4', exact: true })).toHaveValue(
    '70',
  );
  await expect(page.getByTestId('your-verdict')).toHaveText(
    'B is 3.83–10.17 minutes faster per task than A.',
  );

  await page.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.getByText('Started a blank grid.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'A minutes, task 4', exact: true })).toHaveValue(
    '',
  );
  await expect(page.getByTestId('your-verdict-empty')).toBeVisible();
});

test('an empty paste says what to paste instead of a greyed-out button', async ({ page }) => {
  await openExperiment(page, path);

  await page.getByRole('button', { name: 'Fill the grid', exact: true }).click();
  await expect(page.getByTestId('paste-error')).toContainText('Couldn’t read any timings.');
});

test('a paste with no numbers is an error under the box, and the grid is left alone', async ({
  page,
}) => {
  await openExperiment(page, path);

  const firstCell = page.getByRole('textbox', { name: 'A minutes, task 1', exact: true });
  await firstCell.fill('40');

  const box = page.getByRole('textbox', { name: 'Or paste timings', exact: true });
  await box.fill('review\tslow\ndeploy\tfast');
  await page.getByRole('button', { name: 'Fill the grid', exact: true }).click();

  await expect(page.getByTestId('paste-error')).toContainText(
    'None of that reads as a number of minutes, so the grid was left as it was.',
  );
  // Nothing claims the paste worked, the typed row survives, and the text stays to be fixed.
  await expect(page.getByTestId('paste-message')).toHaveText('');
  await expect(firstCell).toHaveValue('40');
  await expect(box).toHaveValue('review\tslow\ndeploy\tfast');
});

test('pasting spreadsheet timings fills the grid and gives the verdict', async ({ page }) => {
  await openExperiment(page, path);
  await design(page, 'Same tasks, done both ways').click();

  await page
    .getByRole('textbox', { name: 'Or paste timings', exact: true })
    .fill('A\tB\r\n40\t35\r\n55\t46\r\n\r\n30\t26\r\n70\t60\r\n45\t38');
  await page.getByRole('button', { name: 'Fill the grid', exact: true }).click();

  await expect(
    page.getByText('Filled 5 tasks from your paste. The header row was skipped.'),
  ).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'B minutes, task 5', exact: true })).toHaveValue(
    '38',
  );
  await expect(page.getByTestId('your-verdict')).toHaveText(
    'B is 3.83–10.17 minutes faster per task than A.',
  );
});

test('a paste with a cell that is not a number says which one', async ({ page }) => {
  await openExperiment(page, path);
  await design(page, 'Same tasks, done both ways').click();

  await page
    .getByRole('textbox', { name: 'Or paste timings', exact: true })
    .fill('40\t35\n55\tabc\n30\t26');
  await page.getByRole('button', { name: 'Fill the grid', exact: true }).click();

  await expect(page.getByText('Task 2: B needs a number of minutes')).toBeVisible();
  await expect(page.getByTestId('your-rows-summary')).toHaveText('Using 2 of 3 tasks.');
});

test('shows METR’s perception gap with its sources', async ({ page }) => {
  await openExperiment(page, path);

  const list = page.getByTestId('perception-list');
  await expect(list).toContainText('METR forecast before the work: +24% (faster).');
  await expect(list).toContainText('METR measured: −19% (19% longer per issue).');
  await expect(list).toContainText('METR participants’ estimate afterward: +20% (faster).');
  await expect(page.getByRole('link', { name: 'METR’s randomized trial' })).toHaveAttribute(
    'href',
    'https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/',
  );
  await expect(page.getByRole('link', { name: 'changed its study design' })).toHaveAttribute(
    'href',
    'https://metr.org/blog/2026-02-24-uplift-update/',
  );
});

test.describe('as WebMCP tools', () => {
  type Answer = {
    example: { verdict: string };
    yours: { result: { verdict: string } | null };
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, path);
    await expect.poll(async () => (await listTools(page)).length).toBe(8);
    expect(await toolRefusals(page)).toEqual([]);
  };

  test('an agent pairs the example and the page shows the new verdict', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'measurement_noise_set_example_design', {
      paired: true,
    });

    expect(result.example.verdict).toBe('distinguishable');
    await expect(page.getByTestId('verdict-result')).toHaveAttribute(
      'data-verdict',
      'distinguishable',
    );
  });

  test('an agent types task times and the page shows their verdict', async ({ page }) => {
    await openWithTools(page);
    await callTool(page, 'measurement_noise_set_grid_design', { paired: true });

    const result = await callTool<Answer>(page, 'measurement_noise_set_task_times', {
      tasks: [
        { task: 1, a: 40, b: 35 },
        { task: 2, a: 55, b: 46 },
        { task: 3, a: 30, b: 26 },
        { task: 4, a: 70, b: 60 },
        { task: 5, a: 45, b: 38 },
      ],
    });

    expect(result.yours.result?.verdict).toBe('distinguishable');
    await expect(page.getByRole('textbox', { name: 'A minutes, task 2', exact: true })).toHaveValue(
      '55',
    );
    await expect(page.getByTestId('your-verdict')).toHaveText(
      'B is 3.83–10.17 minutes faster per task than A.',
    );
  });

  test('an agent pastes timings and the page shows the grid and the verdict', async ({ page }) => {
    await openWithTools(page);
    await callTool(page, 'measurement_noise_set_grid_design', { paired: true });

    const result = await callTool<Answer>(page, 'measurement_noise_paste_timings', {
      text: '40\t35\n55\t46\n30\t26\n70\t60\n45\t38',
    });

    expect(result.yours.result?.verdict).toBe('distinguishable');
    await expect(page.getByRole('textbox', { name: 'A minutes, task 4', exact: true })).toHaveValue(
      '70',
    );
  });

  test('an agent that sends text for minutes is told why, and nothing changes', async ({
    page,
  }) => {
    await openWithTools(page);

    const answer = await callTool<{ ok: boolean; error: string }>(
      page,
      'measurement_noise_set_task_times',
      { tasks: [{ task: 1, a: 'abc' }] },
    );

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('not a number of minutes');
    await expect(page.getByRole('textbox', { name: 'A minutes, task 1', exact: true })).toHaveValue(
      '',
    );
  });
});
