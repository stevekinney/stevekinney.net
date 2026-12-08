import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

// The fixtures are synthetic sessions shaped like real Claude Code and Codex
// files: a streamed response, an advisor call, duplicate Codex events, and a
// Claude Code cost record of $0.45.
const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/model-calculator/${name}`, import.meta.url));

const calculatorPath = '/experiments/model-calculator';

const openCalculator = (page: Page): Promise<void> => openExperiment(page, calculatorPath);

const comparisonRow = (page: Page, model: string) =>
  page
    .getByRole('region', { name: 'Model pricing comparison' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${model}`) }) });

// The Cost column sits right after the model name, so it is the first cell of a row.
const costFor = (page: Page, model: string) => comparisonRow(page, model).getByRole('cell').first();

const answer = (page: Page) => page.getByRole('region', { name: 'Cheapest model', exact: true });

const sessionSummary = (page: Page) =>
  page.getByRole('region', { name: 'Session usage', exact: true });

test('responds with 200 and a descriptive title', async ({ page }) => {
  const response = await page.goto(calculatorPath);

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Model Pricing Calculator/);
});

test('prices one million tokens in and out on every model by default', async ({ page }) => {
  await page.goto(calculatorPath);

  await expect(
    page.getByRole('region', { name: 'Model pricing comparison' }).locator('tbody tr'),
  ).toHaveCount(28);
  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$60.00');
  await expect(costFor(page, 'Qwen3.8-Flash')).toHaveText('$0.50');
  await expect(costFor(page, 'Inkling 2 Small')).toHaveText('$0.65');
  await expect(costFor(page, 'Inkling 2 Mini')).toHaveText('$0.30');
  await expect(costFor(page, 'Flint')).toHaveText('$0.00');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('still shows the prices but disables reading a session', async ({ page }) => {
    await page.goto(calculatorPath);

    await expect(costFor(page, 'Claude Opus 5.5')).toHaveText('$24.00');
    // Without scripts the buttons can't do anything, even in an open zone.
    await expect(
      page.getByRole('button', { name: 'Choose files', includeHidden: true }),
    ).toBeDisabled();
  });
});

test('recalculates as token counts change, including shorthand', async ({ page }) => {
  await openCalculator(page);

  const output = page.getByRole('textbox', { name: 'Output', exact: true });
  await output.fill('500k');

  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$35.00');

  await output.blur();
  await expect(output).toHaveValue('500,000');
});

test('flags a token count it cannot read and keeps the last good value', async ({ page }) => {
  await openCalculator(page);

  const output = page.getByRole('textbox', { name: 'Output', exact: true });
  await output.fill('lots');

  await expect(output).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Enter a whole number')).toBeVisible();
  await expect(page.getByText('Costs below still use 1,000,000.')).toBeVisible();
  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$60.00');

  await output.blur();
  await expect(output).toHaveValue('1,000,000');
  await expect(output).not.toHaveAttribute('aria-invalid', 'true');
});

test('labels the starting counts as an example until they change', async ({ page }) => {
  await openCalculator(page);

  await expect(page.getByText('Example: 1M tokens in, 1M out.')).toBeVisible();

  await page.getByRole('textbox', { name: 'Output', exact: true }).fill('500k');

  await expect(page.getByText('Example: 1M tokens in, 1M out.')).toHaveCount(0);
});

test('starts sorted by cost, cheapest first, with Cost beside the model name', async ({ page }) => {
  await openCalculator(page);

  const comparison = page.getByRole('region', { name: 'Model pricing comparison' });

  await expect(comparison.getByRole('columnheader').nth(1)).toHaveText('Cost');
  await expect(comparison.getByRole('columnheader', { name: 'Cost', exact: true })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await expect(comparison.getByRole('rowheader').first()).toContainText('Flint');
});

test('reverses the sort from the Cost heading', async ({ page }) => {
  await openCalculator(page);

  const comparison = page.getByRole('region', { name: 'Model pricing comparison' });
  await comparison.getByRole('button', { name: 'Cost', exact: true }).click();

  await expect(comparison.getByRole('columnheader', { name: 'Cost', exact: true })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
  await expect(comparison.getByRole('rowheader').first()).not.toContainText('Flint');
});

test('states the cheapest model in words before the inputs', async ({ page }) => {
  await openCalculator(page);

  await expect(answer(page).getByTestId('verdict')).toContainText(
    'is the cheapest at the rates shown, at',
  );
  await expect(answer(page).getByTestId('verdict')).toContainText('for these token counts');
  await expect(answer(page)).toContainText('The most expensive');
  // The free model heads the table below, so the answer says why it names another one.
  await expect(answer(page)).toContainText('so the answer names the cheapest model you pay for');
  await expect(answer(page).getByTestId('verdict-steps')).toContainText(
    'Drop in a Claude Code or Codex session',
  );
});

test('names the cheaper model and what to do for a loaded session', async ({ page }) => {
  await openCalculator(page);
  await page.locator('input[type="file"]').setInputFiles(fixture('claude-code-session.jsonl'));
  await expect(sessionSummary(page)).toBeVisible();

  await expect(answer(page).getByTestId('verdict')).toContainText('for this session');
  await expect(answer(page)).toContainText('At API prices the session cost $0.44');
  await expect(answer(page)).toHaveAttribute('data-verdict-tone', 'neutral');
  await expect(answer(page).getByTestId('verdict-steps')).toContainText('on a small task');
});

test('loads the sample session from the starting point controls', async ({ page }) => {
  await openCalculator(page);

  await page.getByRole('button', { name: 'Load the sample' }).click();

  await expect(sessionSummary(page)).toBeVisible();
  await expect(page.getByText('Loaded the sample session.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '30,005',
  );
  await expect(costFor(page, 'Claude Sonnet 5.5')).toHaveText('$0.17');
});

test('starts blank, and says what to do instead of naming a model', async ({ page }) => {
  await openCalculator(page);

  await page.getByRole('button', { name: 'Start blank' }).click();

  await expect(page.getByText('Started a blank session.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue('0');
  await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('0');
  await expect(answer(page).getByTestId('verdict')).toHaveText(
    'Enter token counts to see which model is cheapest.',
  );
  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$0.00');
});

test('prices usage pasted from an API response', async ({ page }) => {
  await openCalculator(page);

  await page
    .getByRole('textbox', { name: 'Or paste usage' })
    .fill('{"usage":{"input_tokens":2000,"output_tokens":500,"cache_read_input_tokens":10000}}');
  await page.getByRole('button', { name: 'Read pasted text' }).click();

  await expect(page.getByText('Filled the token counts from the pasted usage.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '2,000',
  );
  await expect(page.getByRole('textbox', { name: 'Cached input', exact: true })).toHaveValue(
    '10,000',
  );
  await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('500');
  await expect(sessionSummary(page)).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Or paste usage' })).toHaveValue(/2000/);
});

test('keeps what was typed while an earlier paste was still being read', async ({ page }) => {
  // Reading a paste streams it, so holding the stream holds the read for as long as the test needs.
  await page.addInitScript(() => {
    const gate: { hold: Promise<void> | null; release: () => void } = {
      hold: null,
      release: () => {},
    };
    const stream = Blob.prototype.stream;

    Object.assign(globalThis, { pasteGate: gate });
    Blob.prototype.stream = function (this: Blob): ReadableStream<Uint8Array<ArrayBuffer>> {
      const source = stream.call(this);
      const { hold } = gate;
      if (!hold) return source;

      const reader = source.getReader();

      return new ReadableStream({
        pull: async (controller) => {
          await hold;

          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        },
      });
    };
  });
  await openCalculator(page);

  const paste = page.getByRole('textbox', { name: 'Or paste usage' });
  const typedLater = '{"usage":{"input_tokens":7,"output_tokens":7}}';

  await page.evaluate(() => {
    const { pasteGate } = globalThis as unknown as {
      pasteGate: { hold: Promise<void> | null; release: () => void };
    };
    pasteGate.hold = new Promise((resolve) => {
      pasteGate.release = resolve;
    });
  });
  await paste.fill('{"usage":{"input_tokens":2000,"output_tokens":500}}');
  await page.getByRole('button', { name: 'Read pasted text' }).click();
  await paste.fill(typedLater);
  await page.evaluate(() => {
    (globalThis as unknown as { pasteGate: { release: () => void } }).pasteGate.release();
  });

  await expect(page.getByText('Filled the token counts from the pasted usage.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '2,000',
  );
  await expect(paste).toHaveValue(typedLater);
});

test('prices a transcript pasted as text', async ({ page }) => {
  await openCalculator(page);

  await page
    .getByRole('textbox', { name: 'Or paste usage' })
    .fill(readFileSync(fixture('claude-code-session.jsonl'), 'utf8'));
  await page.getByRole('button', { name: 'Read pasted text' }).click();

  await expect(sessionSummary(page)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '30,005',
  );
});

test('says what it can read when pasted text has no usage, and keeps the text', async ({
  page,
}) => {
  await openCalculator(page);

  const paste = page.getByRole('textbox', { name: 'Or paste usage' });
  await paste.fill('just some words');
  await page.getByRole('button', { name: 'Read pasted text' }).click();

  await expect(page.getByText('Couldn’t find token usage in that text.')).toBeVisible();
  await expect(paste).toHaveAttribute('aria-invalid', 'true');
  await expect(paste).toHaveValue('just some words');
  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$60.00');
});

test('fills in token counts from a Claude Code session and badges the models it used', async ({
  page,
}) => {
  await openCalculator(page);
  await page.locator('input[type="file"]').setInputFiles(fixture('claude-code-session.jsonl'));

  const summary = sessionSummary(page);
  await expect(summary).toBeVisible();
  await expect(page.getByText('Read 1 file. The session’s usage is below.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '30,005',
  );
  await expect(page.getByRole('textbox', { name: 'Cached input', exact: true })).toHaveValue(
    '20,000',
  );
  await expect(
    page.getByRole('textbox', { name: 'One-hour cache writes', exact: true }),
  ).toHaveValue('21,500');
  await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('2,080');

  await expect(summary.locator('dl > div', { hasText: 'Requests' })).toContainText('3');
  await expect(summary.locator('dl > div', { hasText: 'API-equivalent cost' })).toContainText(
    '$0.44',
  );
  await expect(summary).toContainText('Claude Code recorded its own total of $0.45');

  await expect(comparisonRow(page, 'Claude Sonnet 5.5')).toContainText('In session');
  await expect(comparisonRow(page, 'Claude Fable 5.1')).toContainText('In session');
  await expect(costFor(page, 'Claude Sonnet 5.5')).toHaveText('$0.17');
});

test('refuses a file with no model usage and keeps the session already loaded', async ({
  page,
}) => {
  await openCalculator(page);
  const input = page.locator('input[type="file"]');
  const uncached = page.getByRole('textbox', { name: 'Uncached input', exact: true });

  await input.setInputFiles(fixture('claude-code-session.jsonl'));
  await expect(sessionSummary(page)).toBeVisible();
  await expect(uncached).toHaveValue('30,005');

  await input.setInputFiles({
    name: 'notes.jsonl',
    mimeType: 'application/jsonl',
    buffer: Buffer.from('{"hello":"world"}\n'),
  });

  // Said once, under the drop zone, and the session that was loaded is still the one priced.
  await expect(page.getByTestId('drop-error')).toHaveText(
    'Read 1 file, but found no model usage, so nothing changed. Try a session that has at least one response.',
  );
  await expect(sessionSummary(page)).toBeVisible();
  await expect(uncached).toHaveValue('30,005');
});

test('reads a Codex session dropped anywhere on the page', async ({ page }) => {
  await openCalculator(page);

  const dataTransfer = await page.evaluateHandle(
    (contents) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([contents], 'codex-session.jsonl'));

      return transfer;
    },
    readFileSync(fixture('codex-session.jsonl'), 'utf8'),
  );
  await page.getByRole('heading', { name: 'Model Pricing Calculator' }).dispatchEvent('drop', {
    dataTransfer,
  });

  await expect(sessionSummary(page).locator('dl > div', { hasText: 'Requests' })).toContainText(
    '2',
  );
  await expect(page.getByRole('textbox', { name: 'Cached input', exact: true })).toHaveValue(
    '9,000',
  );
  await expect(comparisonRow(page, 'GPT-6 Luna')).toContainText('In session');
  expect(new URL(page.url()).pathname).toBe(calculatorPath);
});

test('clearing the session restores the default token counts', async ({ page }) => {
  await openCalculator(page);
  await page.locator('input[type="file"]').setInputFiles(fixture('codex-session.jsonl'));
  await expect(sessionSummary(page)).toBeVisible();

  await page.getByRole('button', { name: 'Clear session' }).click();

  await expect(sessionSummary(page)).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
    '1,000,000',
  );
  await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$60.00');
});

test('keeps wide tables inside their own scroll areas at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openCalculator(page);
  await page.locator('input[type="file"]').setInputFiles(fixture('claude-code-session.jsonl'));
  await expect(sessionSummary(page)).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

  expect(overflow).toBe(0);
});

test.describe('as WebMCP tools', () => {
  type Comparison = {
    verdict: { headline: string };
    models: { name: string; cost: number; usedInSession: boolean }[];
    session: { requests: number } | null;
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openCalculator(page);
    await expect.poll(async () => (await listTools(page)).length).toBe(6);
  };

  test('an agent sets token counts and the page prices them', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Comparison>(page, 'model_calculator_set_token_counts', {
      output: 500_000,
    });

    expect(result.models.find((model) => model.name === 'GPT-6 Astra')?.cost).toBe(35);
    await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('500,000');
    await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$35.00');
  });

  test('an agent reads a locally loaded session, then clears it', async ({ page }) => {
    await openWithTools(page);

    await page.locator('input[type="file"]').setInputFiles(fixture('claude-code-session.jsonl'));
    await expect(sessionSummary(page)).toBeVisible();
    const priced = await callTool<Comparison>(page, 'model_calculator_get_cost_comparison');

    expect(priced.session?.requests).toBe(3);
    expect(priced.models.find((model) => model.name === 'Claude Sonnet 5.5')).toMatchObject({
      usedInSession: true,
    });
    await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
      '30,005',
    );
    await expect(comparisonRow(page, 'Claude Sonnet 5.5')).toContainText('In session');
    await expect(costFor(page, 'Claude Sonnet 5.5')).toHaveText('$0.17');

    const cleared = await callTool<Comparison>(page, 'model_calculator_clear_session');

    expect(cleared.session).toBeNull();
    await expect(page.getByRole('textbox', { name: 'Uncached input', exact: true })).toHaveValue(
      '1,000,000',
    );
  });

  test('an agent that sends a bad count is told why, and nothing changes', async ({ page }) => {
    await openWithTools(page);

    const answer = await callTool<{ ok: boolean; error: string }>(
      page,
      'model_calculator_set_token_counts',
      { output: -1 },
    );

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('output');
    await expect(costFor(page, 'GPT-6 Astra')).toHaveText('$60.00');
  });

  test('an agent reads the page’s own answer, loads the sample and starts blank', async ({
    page,
  }) => {
    await openWithTools(page);

    const first = await callTool<Comparison>(page, 'model_calculator_get_cost_comparison');

    expect(first.verdict.headline).toContain('is the cheapest at the rates shown, at');
    await expect(answer(page).getByTestId('verdict')).toHaveText(first.verdict.headline);

    const sample = await callTool<Comparison>(page, 'model_calculator_load_sample_session');

    expect(sample.session?.requests).toBe(3);
    await expect(sessionSummary(page)).toBeVisible();

    const blank = await callTool<Comparison>(page, 'model_calculator_start_blank');

    expect(blank.session).toBeNull();
    await expect(answer(page).getByTestId('verdict')).toHaveText(blank.verdict.headline);
  });

  test('an agent prices pasted usage', async ({ page }) => {
    await openWithTools(page);

    await callTool<Comparison>(page, 'model_calculator_price_pasted_text', {
      text: '{"input_tokens": 2000, "output_tokens": 500}',
    });

    await expect(page.getByRole('textbox', { name: 'Output', exact: true })).toHaveValue('500');
  });
});
