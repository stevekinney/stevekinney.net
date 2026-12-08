import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

const explorerPath = '/experiments/hook-explorer';

const eventList = (page: Page) => page.getByTestId('event-list');
const detail = (page: Page) => page.getByTestId('event-detail');
const eventButton = (page: Page, name: string) =>
  eventList(page).getByRole('button', { name, exact: true });

const chooseTool = async (page: Page, label: 'Claude Code' | 'Codex'): Promise<void> => {
  await page.locator('fieldset', { hasText: 'Hooks in' }).getByText(label, { exact: true }).click();
  await expect(page.getByRole('radio', { name: label })).toBeChecked();
};

const openEveryDisclosure = (page: Page): Promise<void> =>
  page
    .getByRole('main')
    .locator('details')
    .evaluateAll((elements) =>
      elements.forEach((element) => {
        if (element instanceof HTMLDetailsElement) element.open = true;
      }),
    );

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the default event before anything runs', async ({ page }) => {
    const response = await page.goto(explorerPath);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Hook Explorer' })).toBeVisible();
    await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('PreToolUse');
    await expect(page.getByTestId('sample-input')).toContainText('"hook_event_name": "PreToolUse"');
  });
});

test('shows PreToolUse for Claude Code on load', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await expect(page.getByRole('radio', { name: 'Claude Code' })).toBeChecked();
  await expect(eventButton(page, 'PreToolUse')).toHaveAttribute('aria-current', 'true');
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('PreToolUse');
  await expect(page.getByTestId('input-fields')).toContainText('tool_name');
  await expect(page.getByTestId('output-fields')).toContainText('permissionDecision');
  await expect(eventList(page).getByRole('button')).toHaveCount(33);
});

test('lists the 14 Codex events and keeps the selected one', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await chooseTool(page, 'Codex');
  await expect(eventList(page).getByRole('button')).toHaveCount(14);
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('PreToolUse');
  await expect(page.getByTestId('comparison')).toContainText('Only in Codex');
  await expect(detail(page)).toContainText('This checker rejects unknown keys');

  await detail(page).getByRole('button', { name: 'See the Claude Code version' }).click();
  await expect(page.getByRole('radio', { name: 'Claude Code' })).toBeChecked();
});

test('filters the event list', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await page.getByLabel('Filter events').fill('compact');
  await expect(eventList(page).getByRole('button')).toHaveCount(2);
  await expect(eventButton(page, 'PreCompact')).toBeVisible();
  await expect(eventButton(page, 'PostCompact')).toBeVisible();

  await page.getByLabel('Filter events').fill('no-such-event');
  await expect(eventList(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByText('No events match')).toBeVisible();
});

test('shows an event’s fields when it’s selected', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await eventButton(page, 'Stop').click();
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('Stop');
  await expect(page.getByTestId('input-fields')).toContainText('stop_hook_active');
  await expect(page.getByTestId('sample-input')).toContainText('"hook_event_name": "Stop"');
  await expect(page.locator('#payload')).toHaveValue(/"hook_event_name": "Stop"/);

  await page.getByTestId('common-input').locator('summary').click();
  await expect(page.getByTestId('common-input')).toContainText('transcript_path');
});

test('checks the sample, then catches a broken payload with its path', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-result')).toContainText('Valid stdin for PreToolUse');

  await page.locator('#payload').fill('{ "session_id": 42, "cwd": "/tmp" }');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('issue-path').first()).toBeVisible();
  await expect(page.getByTestId('issue-path')).toContainText(['session_id']);

  await page.locator('#payload').fill('{ "session_id": ');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-result')).toContainText('isn’t valid JSON');

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.locator('#payload')).toHaveValue(/"hook_event_name": "PreToolUse"/);
});

test('checks stdout against the selected event', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await page.getByText('stdout (what it prints)').click();
  await expect(page.locator('#payload')).toHaveValue(/"hookEventName": "PreToolUse"/);
  await page.locator('#payload').fill('{ "hookSpecificOutput": { "hookEventName": "Stop" } }');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('issue-path')).toContainText(['hookSpecificOutput.hookEventName']);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`never scrolls sideways at 360 pixels wide in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openExperiment(page, explorerPath);

    await openEveryDisclosure(page);
    expect(await horizontalOverflow(page)).toBe(0);

    await page.getByLabel('Event', { exact: true }).selectOption('PermissionRequest');
    await openEveryDisclosure(page);
    expect(await horizontalOverflow(page)).toBe(0);

    // A long unknown key in a strict Codex output comes back in the error message.
    await chooseTool(page, 'Codex');
    await page.getByText('stdout (what it prints)').click();
    const longKey = 'an_unknown_key_without_any_spaces_'.repeat(6);
    await page.locator('#payload').fill(`{ "${longKey}": true }`);
    await page.getByRole('button', { name: 'Check it' }).click();
    await expect(page.getByTestId('check-result')).toContainText(longKey);
    expect(await horizontalOverflow(page)).toBe(0);
  });
}

test('keeps an edited payload when switching events and back', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await page.locator('#payload').fill('{ "pasted": true }');
  await eventButton(page, 'Stop').click();
  await expect(page.locator('#payload')).toHaveValue(/"hook_event_name": "Stop"/);
  await eventButton(page, 'PreToolUse').click();
  await expect(page.locator('#payload')).toHaveValue('{ "pasted": true }');

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.locator('#payload')).toHaveValue(/"hook_event_name": "PreToolUse"/);
});

test('answers in plain words and says what to do next', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await expect(page.getByTestId('check-verdict')).toContainText('Not checked yet');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-verdict')).toHaveText(
    'Valid stdin for PreToolUse in Claude Code',
  );
  await expect(page.getByTestId('check-verdict-tone')).toHaveText('Looks good');

  await page.locator('#payload').fill('{ "session_id": 42, "cwd": "/tmp" }');
  // While the draft changes, the answer prompts for a new check.
  await expect(page.getByTestId('check-verdict')).toContainText('Not checked yet');
  await expect(page.getByRole('region', { name: 'Payload check' })).toBeVisible();
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-verdict-tone')).toHaveText('Needs a fix');
  await expect(page.getByTestId('check-verdict-steps')).toContainText('Start with');
});

test('fills in a tool call and keeps the rest of the payload', async ({ page }) => {
  await openExperiment(page, explorerPath);

  const examples = page.getByRole('group', { name: 'Example tool call' });
  await examples.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('#payload')).toHaveValue(/"tool_name": "Edit"/);
  await expect(page.locator('#payload')).toHaveValue(/"file_path": "\/project\/src\/index.ts"/);
  await expect(page.locator('#payload')).toHaveValue(/"session_id": "<session_id>"/);
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-verdict')).toContainText('Valid stdin');

  await eventButton(page, 'Stop').click();
  await expect(examples).toHaveCount(0);
});

test('keeps text that is not JSON when a tool call is requested', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await page.locator('#payload').fill('{ "tool_name": ');
  await page
    .getByRole('group', { name: 'Example tool call' })
    .getByRole('button', { name: 'Bash' })
    .click();
  await expect(page.locator('#payload')).toHaveValue('{ "tool_name": ');
  await expect(page.getByText('Fix the JSON first, then fill in a tool call.')).toBeVisible();
});

test('offers only the Bash example for Codex', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await chooseTool(page, 'Codex');
  const examples = page.getByRole('group', { name: 'Example tool call' });
  await expect(examples.getByRole('button')).toHaveText(['Bash']);
});

test('moves a pasted payload to the event it names', async ({ page }) => {
  await openExperiment(page, explorerPath);

  const pasted = '```json\n{ "hook_event_name": "Stop", "session_id": "abc" }\n```';
  await page.locator('#payload').fill(pasted);
  await expect(page.getByTestId('detected-event')).toContainText('Stop');
  await page.getByRole('button', { name: 'Switch to Stop' }).click();
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('Stop');
  await expect(page.locator('#payload')).toHaveValue(pasted);
  await expect(page.getByTestId('detected-event')).toHaveCount(0);
});

test('gives the old event its sample back when a pasted payload moves to another event', async ({
  page,
}) => {
  await openExperiment(page, explorerPath);
  const payload = page.locator('#payload');
  const heading = detail(page).getByRole('heading', { level: 2 });

  const pasted = '{ "hook_event_name": "Stop", "session_id": "abc" }';
  await payload.fill(pasted);
  await page.getByRole('button', { name: 'Switch to Stop' }).click();
  await expect(heading).toHaveText('Stop');
  await expect(payload).toHaveValue(pasted);

  // PreToolUse no longer holds the paste, so it shows its own sample and offers no switch.
  await eventButton(page, 'PreToolUse').click();
  await expect(heading).toHaveText('PreToolUse');
  await expect(payload).toHaveValue(/"hook_event_name": "PreToolUse"/);
  await expect(payload).not.toHaveValue(pasted);
  await expect(page.getByTestId('detected-event')).toHaveCount(0);

  // The paste went with the event it names.
  await eventButton(page, 'Stop').click();
  await expect(payload).toHaveValue(pasted);
});

test('reads a payload that was pasted inside a code fence', async ({ page }) => {
  await openExperiment(page, explorerPath);

  const sample = await page.getByTestId('sample-input').innerText();
  await page.locator('#payload').fill('```json\n' + sample + '\n```');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(page.getByTestId('check-verdict')).toContainText('Valid stdin for PreToolUse');
});

test('“Load the sample” says what it did', async ({ page }) => {
  await openExperiment(page, explorerPath);

  const group = page.getByRole('group', { name: 'Starting point for the payload' });
  await group.getByRole('button', { name: 'Load the sample' }).click();
  await expect(page.getByText('Loaded the sample payload.')).toBeVisible();
});

test('says so when Codex lacks the selected event', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await eventButton(page, 'PreModelSwitch').click();
  await chooseTool(page, 'Codex');
  await expect(page.getByTestId('event-status')).toHaveText(
    'Codex has no PreModelSwitch event. Showing PreToolUse.',
  );
});

test('shows when the facts were checked and the onFailure exception', async ({ page }) => {
  await openExperiment(page, explorerPath);

  await expect(page.getByTestId('verified-versions')).toContainText('December 8, 2026');
  await expect(page.getByRole('main')).toContainText('"onFailure": "block"');
});

test('moves focus to the event heading after choosing an event on a narrow screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openExperiment(page, explorerPath);

  await page.getByLabel('Event', { exact: true }).selectOption('Stop');
  await expect(page.locator('#event-heading')).toBeFocused();
});

test.describe('as WebMCP tools', () => {
  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, explorerPath);
    await expect.poll(async () => (await listTools(page)).length).toBe(11);
  };

  test('an agent switches to Codex and selects an event, and the page follows', async ({
    page,
  }) => {
    await openWithTools(page);

    await callTool(page, 'hook_explorer_set_target', { tool: 'codex' });
    await expect(page.getByRole('radio', { name: 'Codex' })).toBeChecked();
    await expect(eventList(page).getByRole('button')).toHaveCount(14);

    await callTool(page, 'hook_explorer_select_event', { event: 'Stop' });
    await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('Stop');
    await expect(page.locator('#payload')).toHaveValue(/"hook_event_name": "Stop"/);
  });

  test('an agent checks a broken payload and the page shows the problem', async ({ page }) => {
    await openWithTools(page);

    const answer = await callTool<{ check: { ok: boolean; issues: { path: string }[] } }>(
      page,
      'hook_explorer_check_payload',
      { payload: '{ "session_id": 42, "cwd": "/tmp" }' },
    );

    expect(answer.check.ok).toBe(false);
    expect(answer.check.issues.map((issue) => issue.path)).toContain('session_id');
    await expect(page.locator('#payload')).toHaveValue('{ "session_id": 42, "cwd": "/tmp" }');
    await expect(page.getByTestId('issue-path')).toContainText(['session_id']);
  });

  test('an agent that names an unknown event is told which exist, and nothing changes', async ({
    page,
  }) => {
    await openWithTools(page);

    const answer = await callTool<{ ok: boolean; error: string }>(
      page,
      'hook_explorer_select_event',
      { event: 'NoSuchEvent' },
    );

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('PreToolUse');
    await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('PreToolUse');
  });
});

test('at phone width the stdin and stdout switch is two equal segments on one row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openExperiment(page, explorerPath);

  const stdin = await page.locator('label', { hasText: 'stdin' }).first().boundingBox();
  const stdout = await page.locator('label', { hasText: 'stdout' }).first().boundingBox();
  if (!stdin || !stdout) throw new Error('The switch has no box.');

  expect(Math.abs(stdin.y - stdout.y)).toBeLessThan(1);
  expect(Math.abs(stdin.width - stdout.width)).toBeLessThan(2);
  expect(Math.abs(stdin.height - stdout.height)).toBeLessThan(1);
});
