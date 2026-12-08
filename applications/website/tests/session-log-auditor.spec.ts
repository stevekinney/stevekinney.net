import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

// The fixtures are synthetic Claude Code sessions: one response logged twice
// with identical usage, a missing `timeout`, a quoted pathspec, a result whose
// call is in no file, a subagent transcript in a `subagents` folder, and a
// line cut off mid-write.
const fixtures = fileURLToPath(new URL('./fixtures/session-log-auditor/', import.meta.url));

const path = '/experiments/session-log-auditor';

const dropZone = (page: Page): Locator =>
  page.getByRole('group', { name: 'Drop your session transcripts or whole folders here' });
const clusterRows = (page: Page): Locator => page.getByTestId('cluster-row');
const clusterRow = (page: Page, signature: string): Locator =>
  clusterRows(page).filter({ has: page.getByRole('button', { name: signature, exact: true }) });

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const chooseFolder = (page: Page): Promise<void> =>
  dropZone(page).locator('input[webkitdirectory]').setInputFiles(fixtures);

const chooseFile = (page: Page, file: string | { name: string; buffer: Buffer }): Promise<void> =>
  dropZone(page)
    .locator('input[type="file"]:not([webkitdirectory])')
    .setInputFiles(
      typeof file === 'string'
        ? file
        : { name: file.name, mimeType: 'application/x-ndjson', buffer: file.buffer },
    );

test.describe('on load', () => {
  test('answers the question from the sample before anything is dropped', async ({ page }) => {
    await openExperiment(page, path);

    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(
      'Is it the model, or your machine?',
    );
    await expect(page.getByTestId('sample-label')).toHaveText('Sample data');
    await expect(page.getByTestId('verdict')).toHaveText(
      '55% of failed tool calls came from your environment, not the model.',
    );
    // The sample's sessions are made up, so its answer is not dressed as the visitor's fault.
    await expect(page.getByRole('region', { name: 'Answer' })).toHaveAttribute(
      'data-verdict-tone',
      'neutral',
    );
    await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Answer' }).getByRole('status')).toHaveAttribute(
      'aria-live',
      'polite',
    );

    // The answer names what to fix first, in sessions order, with each fix in words.
    const steps = page.getByTestId('verdict-steps').getByRole('listitem');
    await expect(page.getByText('What to do next')).toBeVisible();
    await expect(steps).toHaveCount(3);
    await expect(steps.first()).toContainText(
      'A dependency or its types are missing (10 sessions hit).',
    );
    await expect(steps.nth(1)).toContainText('A command the agent expected isn’t there');

    const startingPoint = page.getByRole('group', { name: 'Starting point for the audit' });
    await expect(startingPoint.getByRole('button', { name: 'Load the sample' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show the sample again' })).toHaveCount(0);
    await expect(page.getByTestId('sample-notice')).toContainText('Twenty-four made-up sessions');
    // The page says once that nothing is uploaded, in the drop zone that takes the files.
    await expect(
      page.getByText('Files are read in your browser. Nothing is uploaded.'),
    ).toHaveCount(1);

    await expect(clusterRows(page)).toHaveCount(9);
    await expect(page.getByTestId('timeline-chart')).toBeVisible();
    await expect(page.getByTestId('rules-list').getByRole('listitem')).toHaveCount(7);
    await expect(page.locator('[aria-label="Top clusters table"]')).toHaveAttribute(
      'tabindex',
      '0',
    );
  });

  test('badges each cluster and explains why the floor might be the floor', async ({ page }) => {
    await openExperiment(page, path);

    const timeout = clusterRow(page, 'zsh: command not found: timeout');
    await expect(timeout.getByTestId('verdict-badge')).toHaveText('floor');
    await expect(timeout).toContainText('A command the agent expected isn’t there');
    await expect(
      clusterRow(page, 'FAIL src/cart.test.ts > applies the discount').getByTestId('verdict-badge'),
    ).toHaveText('task');

    await timeout.getByRole('button', { name: 'zsh: command not found: timeout' }).click();
    await expect(page.getByTestId('floor-explainer')).toContainText(
      'macOS doesn’t ship a timeout command.',
    );
    await expect(page.getByTestId('floor-explainer').getByRole('heading', { level: 3 })).toHaveText(
      'Why this might be the floor',
    );
    await expect(timeout).toContainText('missing tool');
    await expect(clusterRows(page).filter({ hasText: /\(ask\)|unclassified/ })).toHaveCount(0);
  });
});

test.describe('your own sessions', () => {
  test('reads a dropped folder, subagents included, and swaps out the sample', async ({ page }) => {
    await openExperiment(page, path);
    await chooseFolder(page);

    await expect(dropZone(page)).toContainText(
      'Read 3 files, 2 sessions, skipped 1 malformed line.',
    );
    await expect(page.getByTestId('sample-label')).toHaveCount(0);
    await expect(page.getByTestId('verdict')).toContainText('60%');
    // The visitor's own sessions do get the tone: more than half the failures are theirs to fix.
    await expect(page.getByRole('region', { name: 'Answer' })).toHaveAttribute(
      'data-verdict-tone',
      'problem',
    );
    await expect(page.getByRole('region', { name: 'Answer' })).toContainText(
      '3 failed tool calls out of 5',
    );
    await expect(page.getByTestId('verdict-steps').getByRole('listitem').first()).toContainText(
      'A command the agent expected isn’t there (2 sessions hit).',
    );

    const timeout = clusterRow(page, 'zsh: command not found: timeout');
    await expect(clusterRows(page).first()).toContainText('zsh: command not found: timeout');
    await expect(timeout.getByTestId('verdict-badge')).toHaveText('floor');
    await timeout.getByRole('button', { name: 'zsh: command not found: timeout' }).click();

    const details = page.getByTestId('cluster-details');
    await expect(details.getByTestId('example-quote').first()).toHaveText(
      'zsh: command not found: timeout',
    );
    await expect(details).toContainText('aaaaaaaa-0000-4000-8000-000000000001.jsonl:3');
    await expect(details).toContainText('Exit code: 1');

    await page.getByRole('button', { name: 'Load the sample' }).click();
    await expect(page.getByTestId('verdict')).toContainText('55%');
    await expect(page.getByTestId('sample-label')).toBeVisible();
    await expect(page.getByText('Loaded the sample audit.')).toBeVisible();
  });

  test('announces “Load the sample” again when the sample is already showing', async ({ page }) => {
    await openExperiment(page, path);
    const startingPoint = page.getByRole('group', { name: 'Starting point for the audit' });
    const status = startingPoint.locator('..').getByRole('status');
    const loadSample = startingPoint.getByRole('button', { name: 'Load the sample' });

    await loadSample.click();
    await expect(status).toHaveText('Loaded the sample audit.');

    // A screen reader speaks a live region when its text changes, and the DOM is all a spec can
    // see of that, so count the changes to the region's text on the second press.
    await status.evaluate((element) => {
      const changes: string[] = [];
      new MutationObserver((records) => {
        for (const record of records) changes.push(record.type);
      }).observe(element, { characterData: true, childList: true, subtree: true });
      Object.assign(window, { liveRegionChanges: changes });
    });

    await loadSample.press('Enter');

    await expect(status).toHaveText('Loaded the sample audit.');
    const changes = await page.evaluate(
      () => (window as unknown as { liveRegionChanges: string[] }).liveRegionChanges,
    );
    // The text is cleared, then set again: two changes. Setting the same text twice makes none.
    expect(changes.length).toBeGreaterThanOrEqual(2);
    await expect(loadSample).toBeFocused();
  });

  test('cancels a large read and keeps what was there', async ({ page }, testInfo) => {
    await openExperiment(page, path);

    // Each line is a response the reader has to parse and keep, so reading takes a while.
    const lines = Array.from({ length: 160_000 }, (_, index) =>
      JSON.stringify({
        type: 'assistant',
        sessionId: 'big',
        timestamp: '2026-09-01T00:00:00.000Z',
        message: {
          id: `msg_${index}`,
          model: 'claude-opus-5-5',
          content: [{ type: 'text', text: 'x'.repeat(120) }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      }),
    );
    const big = testInfo.outputPath('big.jsonl');
    writeFileSync(big, `${lines.join('\n')}\n`);
    await chooseFile(page, big);

    await expect(page.getByTestId('read-progress')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(dropZone(page)).toContainText('Cancelled. Nothing new was loaded.');
    await expect(page.getByTestId('sample-label')).toBeVisible();
  });
});

test.describe('at phone width', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`never scrolls sideways, chart tooltip included, in ${colorScheme} mode`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.emulateMedia({ colorScheme });
      await openExperiment(page, path);

      await clusterRows(page).first().getByRole('button').first().click();
      await expect(page.getByTestId('cluster-details')).toBeVisible();

      // Hover the chart near its right edge, where a tooltip is likeliest to spill.
      const chart = page.getByTestId('timeline-chart');
      await chart.scrollIntoViewIfNeeded();
      const bounds = (await chart.boundingBox())!;
      await page.mouse.move(bounds.x + bounds.width - 4, bounds.y + bounds.height / 2);

      const tooltip = page.getByTestId('timeline-chart-tooltip');
      await expect(tooltip).toBeVisible();
      let box = (await tooltip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);

      // And with the keyboard.
      await chart.focus();
      await page.keyboard.press('End');
      await expect(tooltip).toBeVisible();
      box = (await tooltip.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(360);

      expect(await horizontalOverflow(page)).toBe(0);
    });
  }

  test('wraps a long tool name and error from a transcript', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openExperiment(page, path);

    const long = 'x'.repeat(150);
    const session = `session-${long}`;
    const transcript = [
      {
        type: 'assistant',
        sessionId: session,
        timestamp: '2026-09-03T10:00:00.000Z',
        cwd: `/work/${long}`,
        message: {
          id: 'msg_long',
          model: `claude-opus-5-5-${long}`,
          content: [{ type: 'tool_use', id: 'call_long', name: `Tool${long}`, input: {} }],
          usage: { input_tokens: 10, output_tokens: 20 },
        },
      },
      {
        type: 'user',
        sessionId: session,
        timestamp: '2026-09-03T10:00:01.000Z',
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'call_long',
              is_error: true,
              content: `Exit code 2\nerror:${long}${long}`,
            },
          ],
        },
      },
    ]
      .map((record) => JSON.stringify(record))
      .join('\n');

    await chooseFile(page, { name: `${long}.jsonl`, buffer: Buffer.from(transcript) });
    await expect(page.getByTestId('sample-label')).toHaveCount(0);

    await clusterRows(page).first().getByRole('button').first().click();
    await expect(page.getByTestId('cluster-details')).toBeVisible();

    expect(await horizontalOverflow(page)).toBe(0);
  });
});

test.describe('as WebMCP tools', () => {
  type Audit = {
    showing: string;
    sessions: number;
    floorShare: number | null;
    answer: { headline: string; tone: string | null; toneLabel: string | null; steps: string[] };
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, path);
    await expect.poll(async () => (await listTools(page)).length).toBe(5);
  };

  test('an agent reads the transcripts it is given and the page shows them', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Audit & { ok: boolean }>(
      page,
      'session_log_auditor_load_transcripts',
      {
        files: readdirSync(fixtures, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'))
          .map((entry) => ({
            name: `${entry.parentPath}/${entry.name}`.slice(fixtures.length),
            text: readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8'),
          })),
      },
    );

    expect(result.ok).toBe(true);
    expect(result.sessions).toBe(2);
    await expect(dropZone(page)).toContainText(
      'Read 3 files, 2 sessions, skipped 1 malformed line.',
    );
    await expect(page.getByTestId('sample-label')).toHaveCount(0);
    await expect(page.getByTestId('verdict')).toContainText('60%');

    await callTool(page, 'session_log_auditor_show_sample');
    await expect(page.getByTestId('verdict')).toContainText('55%');
  });

  test('an agent reads the sample and one cluster', async ({ page }) => {
    await openWithTools(page);

    const audit = await callTool<Audit>(page, 'session_log_auditor_get_audit');
    expect(audit.showing).toBe('sample');
    // The tool carries the page's own words.
    await expect(page.getByTestId('verdict')).toHaveText(audit.answer.headline);
    expect(audit.answer.tone).toBeNull();
    await expect(page.getByTestId('verdict-tone')).toHaveCount(0);
    await expect(page.getByTestId('verdict-steps').getByRole('listitem')).toHaveText(
      audit.answer.steps,
    );

    const cluster = await callTool<{ verdict: string }>(page, 'session_log_auditor_get_cluster', {
      signature: 'zsh: command not found: timeout',
    });
    expect(cluster.verdict).toBe('floor');
  });

  test('an agent cancels a read it started and the page keeps the sample', async ({ page }) => {
    await openWithTools(page);

    // Start the read from inside the page without waiting for it, then cancel from a second call.
    await page.evaluate(() => {
      const line = JSON.stringify({
        type: 'assistant',
        sessionId: 'big',
        timestamp: '2026-09-01T00:00:00.000Z',
        message: {
          id: 'msg_0',
          model: 'claude-opus-5-5',
          content: [{ type: 'text', text: 'x'.repeat(120) }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      });
      const text = `${Array.from({ length: 160_000 }, () => line).join('\n')}\n`;
      const context = (
        document as unknown as {
          modelContext: { callTool: (name: string, input: object) => Promise<string> };
        }
      ).modelContext;

      (window as unknown as { reading: Promise<string> }).reading = context.callTool(
        'session_log_auditor_load_transcripts',
        { files: [{ name: 'big.jsonl', text }] },
      );
    });
    await expect(page.getByTestId('read-progress')).toBeVisible();

    const cancelled = await callTool<{ cancelled: boolean; status: string }>(
      page,
      'session_log_auditor_cancel_read',
    );
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.status).toBe('Cancelled. Nothing new was loaded.');

    const reading = await page.evaluate(async () =>
      JSON.parse(await (window as unknown as { reading: Promise<string> }).reading),
    );
    expect(reading.ok).toBe(false);
    await expect(dropZone(page)).toContainText('Cancelled. Nothing new was loaded.');
    await expect(page.getByTestId('sample-label')).toBeVisible();
  });

  test('an agent that sends text with no sessions is told why, and nothing changes', async ({
    page,
  }) => {
    await openWithTools(page);

    const answer = await callTool<{ ok: boolean; error: string }>(
      page,
      'session_log_auditor_load_transcripts',
      { files: [{ name: 'notes.jsonl', text: 'not json' }] },
    );

    expect(answer.ok).toBe(false);
    // One file was sent, so the sentence says "that file", and says what happened to the results.
    expect(answer.error).toBe(
      'Nothing in that file looked like a Claude Code session, so the results below are unchanged.',
    );
    await expect(page.getByTestId('sample-label')).toBeVisible();
  });
});

test('draws the examples in the rules as code, with no stray backticks', async ({ page }) => {
  await openExperiment(page, path);

  const rules = page.getByTestId('rules-list');
  await expect(rules).not.toContainText('`');
  await expect(rules.locator('code', { hasText: 'nomatch' })).toBeVisible();
});
