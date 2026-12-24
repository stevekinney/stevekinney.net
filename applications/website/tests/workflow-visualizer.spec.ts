import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

const path = '/experiments/workflow-visualizer';

// Made-up workflows: one shaped unlike the sample (a helper called twice, a
// loop, a nested workflow), and one with a mistake for every check, plus a long
// unbroken label and model ID for the narrow-screen test.
const triageFixture = fileURLToPath(
  new URL('./fixtures/workflow-visualizer/triage-issues.workflow.js', import.meta.url),
);
const brokenFixture = fileURLToPath(
  new URL('./fixtures/workflow-visualizer/broken-checks.workflow.js', import.meta.url),
);

const diagram = (page: Page) => page.getByTestId('diagram');
const verdict = (page: Page) => page.getByTestId('verdict');
const agentNode = (page: Page, text: string) =>
  page.getByTestId('agent-node').filter({ hasText: text });
const fileInput = (page: Page) =>
  page.locator('[data-file-drop-zone] input[type="file"]:not([webkitdirectory])');

/** Waits for the full editor, which replaces the plain text area once it loads. */
const scriptEditor = async (page: Page) => {
  const content = page.locator('.cm-content');
  await expect(content).toBeVisible();

  return content;
};

const replaceScript = async (page: Page, text: string): Promise<void> => {
  const editor = await scriptEditor(page);
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
};

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const smallWorkflow = `export const meta = { name: 'count-todos', description: 'Count the TODO comments' };

const count = await agent('Count the TODO comments in src/.', { label: 'Count TODOs', model: 'haiku' });
return count;
`;

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the sample’s diagram, counts, and verdict from the HTML', async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Workflow Visualizer' }),
    ).toBeVisible();
    await expect(verdict(page)).toHaveText('No errors found');
    await expect(page.getByTestId('summary-agents')).toHaveText('4');
    await expect(page.getByTestId('summary-fan-outs')).toHaveText('2');

    await expect(page.getByTestId('workflow-start')).toContainText('review-changed-files');
    await expect(diagram(page).getByRole('heading', { level: 3 })).toHaveText([
      'Collect',
      'Review',
      'Summarize',
    ]);
    await expect(agentNode(page, 'List changed files')).toBeVisible();
    await expect(agentNode(page, 'Review file')).toBeVisible();
    await expect(page.getByTestId('pipeline')).toContainText('Once for each file in changed.files');
    await expect(page.getByTestId('fan-out')).toContainText(
      'Once for each finding in review?.findings ?? []',
    );
  });
});

test('says it starts with a sample and offers the sample, a blank start, and a file at the top', async ({
  page,
}) => {
  await openExperiment(page, path);
  await scriptEditor(page);

  const intro = page.locator('main header').first();
  await expect(intro).toContainText('sample workflow');
  await expect(intro.getByRole('group', { name: 'Starting point for the workflow' })).toBeVisible();
  await expect(intro.getByRole('button', { name: 'Load the sample' })).toBeEnabled();
  await expect(intro.getByRole('link', { name: 'load a file' })).toHaveAttribute(
    'href',
    '#load-heading',
  );

  // The controls come before the diagram.
  const controlsBox = await intro.getByRole('button', { name: 'Start blank' }).boundingBox();
  const diagramBox = await diagram(page).boundingBox();
  expect(controlsBox?.y ?? Infinity).toBeLessThan(diagramBox?.y ?? 0);

  await intro.getByRole('button', { name: 'Start blank' }).click();
  await expect(page.getByText('Started a blank workflow.')).toBeVisible();
  await expect(page.getByTestId('workflow-start')).toContainText('my-workflow');
  await expect(page.getByTestId('summary-agents')).toHaveText('0');
  // A script with nothing in it passes every check; green "No errors found" would be wrong here.
  await expect(verdict(page)).toHaveText('Nothing to run yet');

  await intro.getByRole('button', { name: 'Undo the last load' }).click();
  await expect(agentNode(page, 'List changed files')).toBeVisible();
});

test('keeps focus in the starting-point controls after undoing a load', async ({ page }) => {
  await openExperiment(page, path);
  await scriptEditor(page);

  const startingPoint = page.getByRole('group', { name: 'Starting point for the workflow' });
  const undo = startingPoint.getByRole('button', { name: 'Undo the last load' });
  await expect(undo).toHaveCount(0);

  await startingPoint.getByRole('button', { name: 'Start blank' }).click();
  await expect(undo).toBeVisible();

  // Undo from the keyboard. The button leaves the page as it runs, and focus has to go somewhere.
  await undo.focus();
  await page.keyboard.press('Enter');

  await expect(agentNode(page, 'List changed files')).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(startingPoint).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await expect(
    startingPoint
      .locator('..')
      .getByRole('status')
      .filter({ hasText: 'Restored your previous script.' }),
  ).toBeVisible();

  // The next Tab lands on the first starting-point button, not back at the top of the page.
  await page.keyboard.press('Tab');
  await expect(startingPoint.getByRole('button', { name: 'Load the sample' })).toBeFocused();
});

test('puts the script before its answer on a phone, with what to do next', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openExperiment(page, path);
  const editor = await scriptEditor(page);

  await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');
  await expect(page.getByTestId('verdict-steps')).toContainText('.claude/workflows/');
  const editorBox = await editor.boundingBox();
  const verdictBox = await verdict(page).boundingBox();
  const summaryBox = await page.getByTestId('summary').boundingBox();
  expect(editorBox?.y ?? Infinity).toBeLessThan(812);
  expect(editorBox?.y ?? Infinity).toBeLessThan(verdictBox?.y ?? 0);
  expect(verdictBox?.y ?? Infinity).toBeLessThan(summaryBox?.y ?? 0);

  await fileInput(page).setInputFiles(brokenFixture);
  await expect(verdict(page)).toHaveText('2 errors to fix');
  await expect(page.getByTestId('verdict-tone')).toHaveText('Needs a fix');
  await expect(page.getByTestId('verdict-steps')).toContainText('Start with the error on line');
});

test('offers to remove a Markdown code fence around a pasted script', async ({ page }) => {
  await openExperiment(page, path);

  await replaceScript(page, `\`\`\`js\n${smallWorkflow}\`\`\``);
  await expect(page.getByTestId('parse-error')).toBeVisible();
  await page.getByRole('button', { name: 'Remove the code fence' }).click();

  await expect(page.getByTestId('parse-error')).toHaveCount(0);
  await expect(agentNode(page, 'Count TODOs')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove the code fence' })).toHaveCount(0);
});

test('draws the sample once the page is interactive', async ({ page }) => {
  await openExperiment(page, path);

  await expect(agentNode(page, 'Write the summary')).toContainText('opus');
  await expect(agentNode(page, 'List changed files')).toContainText('{ files, base? }');
  await expect(diagram(page)).toHaveAttribute('data-stale', 'false');
  await expect(page.locator('section[aria-labelledby="codex-export-heading"]')).toBeVisible();
});

test('follows edits to the script, and keeps the last diagram while it doesn’t parse', async ({
  page,
}) => {
  await openExperiment(page, path);

  await replaceScript(page, smallWorkflow);
  await expect(agentNode(page, 'Count TODOs')).toBeVisible();
  await expect(agentNode(page, 'List changed files')).toHaveCount(0);
  await expect(page.getByTestId('summary-agents')).toHaveText('1');
  await expect(page.getByTestId('workflow-start')).toContainText('count-todos');

  // The small workflow ends with a newline, so the broken statement is line 5.
  await replaceScript(page, `${smallWorkflow}const broken = ;\n`);
  await expect(page.getByTestId('parse-error')).toContainText('Line 5:');
  await expect(page.getByRole('status').filter({ hasText: 'Line 5:' })).toHaveCount(1);
  await expect(page.getByRole('alert').filter({ hasText: 'Line 5:' })).toHaveCount(0);
  await expect(diagram(page)).toHaveAttribute('data-stale', 'true');
  await expect(page.getByTestId('stale-notice')).toHaveText(
    'This is the last version that worked. Fix line 5 to update it.',
  );
  await expect(agentNode(page, 'Count TODOs')).toBeVisible();
  await expect(verdict(page)).toHaveText('1 error to fix');

  await replaceScript(page, smallWorkflow);
  await expect(page.getByTestId('parse-error')).toHaveCount(0);
  await expect(diagram(page)).toHaveAttribute('data-stale', 'false');
  await expect(verdict(page)).toHaveText('No errors found');
});

test('selects an agent’s line in the script when its node is clicked', async ({ page }) => {
  await openExperiment(page, path);
  const editor = await scriptEditor(page);

  const reviewer = agentNode(page, 'Review file');
  await reviewer.click();

  await expect(reviewer).toHaveAttribute('aria-current', 'true');
  await expect(editor).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => document.getSelection()?.toString() ?? ''))
    .toContain('agent(`Review ${file} for correctness bugs.');
});

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 1024, height: 700 },
]) {
  test(`keeps the script in view while the diagram scrolls at ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openExperiment(page, path);
    await scriptEditor(page);

    const editor = page.locator('.cm-editor');
    const lastAgent = agentNode(page, 'Write the summary');

    for (const step of [page.getByTestId('pipeline'), lastAgent]) {
      await step.evaluate((node) => node.scrollIntoView({ block: 'end' }));
      await expect(editor).toBeInViewport({ ratio: 1 });
      await expect(step).toBeInViewport();
    }

    // Opening the agent's line scrolls the editor, not the page, so both stay on screen.
    const scrolled = await page.evaluate(() => window.scrollY);
    await lastAgent.click();
    await expect(page.locator('.cm-content')).toBeFocused();
    await expect(
      page.locator('.cm-line').filter({ hasText: 'const summary = await agent(' }),
    ).toBeInViewport();
    await expect(editor).toBeInViewport({ ratio: 1 });
    await expect(lastAgent).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });
}

test('explains a repeated step once, and still names each result', async ({ page }) => {
  await openExperiment(page, path);

  await replaceScript(
    page,
    `export const meta = { name: 'audit', description: 'Audit each package' };

const read = await parallel(args.map((name) => () => agent(name, { label: 'Read' })));
const checked = await parallel(args.map((name) => () => agent(name, { label: 'Check' })));
await agent('List the failures', { label: 'List the failures' });
`,
  );

  await expect(page.getByTestId('fan-out')).toHaveCount(2);
  await expect(diagram(page).getByText('Runs them together')).toHaveCount(1);
  await expect(page.getByTestId('fan-out').first()).toContainText('Runs them together');
  await expect(page.getByTestId('fan-out').first()).toContainText('Saved as read');
  await expect(page.getByTestId('fan-out').last()).toContainText('Saved as checked');
  // A label that repeats its prompt is shown once.
  await expect(diagram(page).getByText('List the failures')).toHaveCount(1);
});

for (const { name, viewport } of [
  { name: 'a computer', viewport: { width: 1280, height: 900 } },
  { name: 'a phone', viewport: { width: 375, height: 812 } },
]) {
  test(`keeps every line number in one column, clear of the steps, on ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openExperiment(page, path);
    await scriptEditor(page);

    for (const fixture of [null, triageFixture]) {
      if (fixture) {
        await fileInput(page).setInputFiles(fixture);
        await expect(agentNode(page, 'List open issues')).toBeVisible();
      }

      const measured = await diagram(page).evaluate((node) => {
        const numbers = [...node.querySelectorAll('.line-number')].map((element) =>
          element.getBoundingClientRect(),
        );
        const agents = [...node.querySelectorAll('[data-testid="agent-node"]')];

        return {
          lefts: [...new Set(numbers.map(({ left }) => Math.round(left)))],
          right: Math.max(...numbers.map(({ right }) => right)),
          firstEdge: Math.min(...agents.map((agent) => agent.getBoundingClientRect().left)),
          besideTheirStep: agents.every((agent) => {
            const number = agent.querySelector('.line-number')!.getBoundingClientRect();
            const box = agent.getBoundingClientRect();
            return number.top >= box.top && number.bottom <= box.bottom;
          }),
        };
      });

      expect(measured.lefts).toHaveLength(1);
      expect(measured.right).toBeLessThan(measured.firstEdge);
      expect(measured.besideTheirStep).toBe(true);
      expect(await horizontalOverflow(page)).toBe(0);
    }
  });
}

test('draws a stack only for agents that run at the same time', async ({ page }) => {
  await openExperiment(page, path);

  const stacked = (text: string) =>
    agentNode(page, text).evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).boxShadow !== 'none'),
    );

  expect(await stacked('Review file')).toEqual([true]);
  expect(await stacked('Verify file:finding.line')).toEqual([true]);
  expect(await stacked('List changed files')).toEqual([false]);

  // A loop isn't a stack: the diagram can't tell whether its agents overlap.
  await fileInput(page).setInputFiles(triageFixture);
  await expect(page.getByTestId('loop')).toBeVisible();
  expect(await stacked('Classify issue')).toEqual([false, false]);
});

test('wraps a placeholder that is wider than its box on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openExperiment(page, path);

  await replaceScript(
    page,
    `export const meta = { name: 'nested', description: 'Nested conditions' };
if (args.a) { if (args.b) { if (args.c) {
await agent(\`Check \${finding.location.column} and \${args?.base ?? 'mainline'}\`, { label: 'Deep' });
} } }
`,
  );

  const agent = agentNode(page, 'Deep');
  await expect(agent).toBeVisible();
  expect(
    await agent.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return [...node.querySelectorAll('code')].every(
        (code) => code.getBoundingClientRect().right <= box.right,
      );
    }),
  ).toBe(true);
  expect(await horizontalOverflow(page)).toBe(0);
});

test('keeps the out-of-date diagram at full strength, and its notice opens the line', async ({
  page,
}) => {
  await openExperiment(page, path);
  const editor = await scriptEditor(page);

  await replaceScript(page, `${smallWorkflow}const broken = ;\n`);
  const notice = page.getByTestId('stale-notice');
  await expect(notice).toBeVisible();
  expect(
    await agentNode(page, 'List changed files').evaluate((node) => {
      for (let element: Element | null = node; element; element = element.parentElement) {
        const { opacity, filter } = getComputedStyle(element);
        if (opacity !== '1' || filter !== 'none') return false;
      }
      return true;
    }),
  ).toBe(true);

  await notice.getByRole('button', { name: 'line 5' }).click();
  await expect(editor).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => document.getSelection()?.toString() ?? ''))
    .toContain('const broken = ;');
});

test('loads a workflow file and draws it', async ({ page }) => {
  await openExperiment(page, path);
  await scriptEditor(page);

  await fileInput(page).setInputFiles(triageFixture);
  await expect(page.getByText('Loaded triage-issues.workflow.js.')).toBeVisible();

  await expect(page.locator('.cm-content')).toContainText("name: 'triage-issues'");
  await expect(page.getByTestId('workflow-start')).toContainText('triage-issues');
  await expect(agentNode(page, 'List open issues')).toBeVisible();
  await expect(agentNode(page, 'List stale issues')).toBeVisible();
  // The helper is drawn at both of its call sites.
  await expect(page.getByTestId('helper')).toHaveCount(2);
  await expect(agentNode(page, 'Classify issue')).toHaveCount(2);
  await expect(diagram(page)).toContainText('Repeat for each issue in open?.issues ?? []');
  await expect(diagram(page)).toContainText('Runs the workflow draft-replies');
  await expect(page.getByTestId('summary-agents')).toHaveText('4');
  await expect(verdict(page)).toHaveText('No errors found');

  await page.getByRole('button', { name: 'Load the sample' }).click();
  await expect(agentNode(page, 'List changed files')).toBeVisible();
  await expect(page.getByTestId('helper')).toHaveCount(0);

  // Loading the sample replaced the triage script, and Undo brings it back.
  await page.getByRole('button', { name: 'Undo the last load' }).click();
  await expect(page.getByTestId('helper')).toHaveCount(2);
  await expect(agentNode(page, 'List changed files')).toHaveCount(0);
});

/**
 * The lowest contrast between any text in the editor and the selection color behind it. The page's
 * colors are `oklch`, so a canvas turns each one into the red, green and blue the ratio needs.
 */
const lowestSelectionContrast = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const selection = document.querySelector('.cm-selectionBackground');
    if (!context || !selection) return 0;

    const luminance = (color: string): number => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0] = [...context.getImageData(0, 0, 1, 1).data].map(
        (channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        },
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };

    const background = luminance(getComputedStyle(selection).backgroundColor);
    const ratios = [...document.querySelectorAll('.cm-line, .cm-line span')].map((element) => {
      const text = luminance(getComputedStyle(element).color);
      return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
    });

    return ratios.length > 0 ? Math.min(...ratios) : 0;
  });

for (const colorScheme of ['light', 'dark'] as const) {
  test(`keeps the line selected from the diagram readable in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(path);
    await scriptEditor(page);

    await agentNode(page, 'Write the summary').click();
    await expect(page.locator('.cm-editor.cm-focused')).toBeVisible();
    await expect(page.locator('.cm-selectionBackground').first()).toBeVisible();

    expect(await lowestSelectionContrast(page)).toBeGreaterThanOrEqual(4.5);
  });
}

test('asks which workflow to load when several arrive together', async ({ page }) => {
  await openExperiment(page, path);
  await scriptEditor(page);

  await fileInput(page).setInputFiles([triageFixture, brokenFixture]);
  await expect(page.getByText('Found 2 workflow scripts. Pick one below.')).toBeVisible();

  await page.getByRole('button', { name: 'triage-issues.workflow.js' }).click();
  await expect(agentNode(page, 'List open issues')).toBeVisible();
});

test('lists what’s wrong with a broken workflow', async ({ page }) => {
  await openExperiment(page, path);
  const editor = await scriptEditor(page);

  await fileInput(page).setInputFiles(brokenFixture);
  await expect(verdict(page)).toHaveText('2 errors to fix');

  const checks = page.getByTestId('checks');
  await expect(checks).toContainText('Date.now() throws in a workflow');
  await expect(checks).toContainText('effort must be low, medium, high, xhigh, or max');
  await expect(checks).toContainText("phase('Reveiw') on line 9 matches no meta.phases title");
  await expect(checks).toContainText('modle isn’t an agent() option');
  await expect(checks).toContainText('.filter(Boolean) on line 20 drops the null');

  await checks.getByRole('button', { name: 'Show line 7' }).click();
  await expect(editor).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => document.getSelection()?.toString() ?? ''))
    .toContain('const started = Date.now();');
});

test('refuses a file too large for Claude Code to load', async ({ page }) => {
  await openExperiment(page, path);
  await scriptEditor(page);

  await fileInput(page).setInputFiles({
    name: 'huge.workflow.js',
    mimeType: 'text/javascript',
    buffer: Buffer.alloc(600 * 1024, 'a'),
  });
  await expect(
    page.getByRole('alert').filter({ hasText: 'Choose a workflow script of 512 KB or less' }),
  ).toContainText('huge.workflow.js is 600 KB');
  await expect(agentNode(page, 'List changed files')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`shows every section without scrolling sideways at 360 pixels in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openExperiment(page, path);
    await scriptEditor(page);

    const sections = [
      page.getByTestId('summary'),
      verdict(page),
      page.getByRole('heading', { name: 'Diagram', exact: true }),
      page.getByRole('heading', { name: 'Script', exact: true }),
      page.locator('section[aria-labelledby="codex-export-heading"]'),
      page.getByRole('heading', { name: 'Load a workflow', exact: true }),
      page.getByRole('heading', { name: 'Notes', exact: true }),
    ];
    for (const section of sections) {
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }

    // Stacked, the script is the first input above the diagram.
    const diagramBox = await diagram(page).boundingBox();
    const editorBox = await page.locator('.cm-editor').boundingBox();
    expect(editorBox?.y ?? Infinity).toBeLessThan(diagramBox?.y ?? 0);
    expect(await horizontalOverflow(page)).toBe(0);

    // A long unbroken label and model ID wrap instead of widening the page.
    await fileInput(page).setInputFiles(brokenFixture);
    await expect(verdict(page)).toHaveText('2 errors to fix');
    await expect(page.getByTestId('agent-node')).toContainText('a-review-label-that-keeps-going');
    expect(await horizontalOverflow(page)).toBe(0);

    await page.getByTestId('agent-node').click();
    expect(await horizontalOverflow(page)).toBe(0);
  });
}

test.describe('as WebMCP tools', () => {
  type Answer = {
    ok?: boolean;
    error?: string;
    summary: { agentCalls: number };
    verdict: { headline: string; tone: string | null; steps: string[] };
    workflow: { name: string } | null;
    export: { options: { models: Record<string, string> } };
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openExperiment(page, path);
    await scriptEditor(page);
    await expect.poll(async () => (await listTools(page)).length).toBe(12);
  };

  test('an agent replaces the script and the page redraws it', async ({ page }) => {
    await openWithTools(page);

    const result = await callTool<Answer>(page, 'workflow_visualizer_set_script', {
      script: smallWorkflow,
    });

    expect(result.workflow?.name).toBe('count-todos');
    expect(result.summary.agentCalls).toBe(1);
    await expect(agentNode(page, 'Count TODOs')).toBeVisible();
    await expect(page.getByTestId('summary-agents')).toHaveText('1');
    await expect(verdict(page)).toHaveText('No errors found');
  });

  test('an agent loads a workflow as text, then undoes the load', async ({ page }) => {
    await openWithTools(page);

    const loaded = await callTool<Answer>(page, 'workflow_visualizer_load_files', {
      files: [{ path: 'count-todos.workflow.js', text: smallWorkflow }],
    });

    expect(loaded.ok).toBe(true);
    await expect(page.getByText('Loaded count-todos.workflow.js.')).toBeVisible();
    await expect(agentNode(page, 'Count TODOs')).toBeVisible();

    await callTool(page, 'workflow_visualizer_undo_load');
    await expect(agentNode(page, 'List changed files')).toBeVisible();
  });

  test('an agent changes the export settings and the preview follows', async ({ page }) => {
    await openWithTools(page);
    await expect(page.getByTestId('codex-export-preview')).toContainText('const CONFIG = {');

    const result = await callTool<Answer>(page, 'workflow_visualizer_set_export_options', {
      models: { sonnet: 'gpt-test-model' },
    });

    expect(result.export.options.models).toEqual({ sonnet: 'gpt-test-model' });
    await expect(page.getByTestId('codex-export-preview')).toContainText(
      "sonnet: 'gpt-test-model',",
    );
    await expect(page.getByRole('combobox', { name: /^sonnet\b/ })).toHaveValue('gpt-test-model');
  });

  test('an agent that names a model the script does not use is told why', async ({ page }) => {
    await openWithTools(page);

    const answer = await callTool<Answer>(page, 'workflow_visualizer_set_export_options', {
      models: { gemini: 'gpt-test-model' },
    });

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('gemini');
    await expect(page.getByTestId('codex-export-preview')).not.toContainText('gpt-test-model');
  });
});
