import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { openExperiment } from './helpers/open-experiment';
import { callTool, installModelContext, listTools } from './helpers/web-mcp';

const generatorPath = '/experiments/design-tokens';

/**
 * Opens the page and waits for the sections that load after it is interactive (the scales, the
 * contrast report and the files), so a test that expects something to be absent is not
 * satisfied by a section that has not arrived yet.
 */
const openGenerator = async (page: Page, search = ''): Promise<void> => {
  await openExperiment(page, `${generatorPath}${search}`);
  await expect(page.getByRole('group', { name: 'brand scale', exact: true })).toBeVisible();
  await expect(page.getByTestId('contrast-table')).toBeVisible();
  await expect(page.getByLabel('File', { exact: true })).toBeVisible();
};

const preview = (page: Page): Locator => page.getByTestId('theme-preview');

/** One CSS variable the generator applied to the preview, and to nothing else on the page. */
const appliedVariable = (page: Page, name: string): Promise<string> =>
  preview(page).evaluate(
    (element, variable) => (element as HTMLElement).style.getPropertyValue(variable).trim(),
    name,
  );

const brandField = (page: Page): Locator =>
  page.getByRole('textbox', { name: 'Brand color', exact: true });

const selectFile = (page: Page, id: string): Promise<string[]> =>
  page.getByLabel('File', { exact: true }).selectOption(id);

const fileText = (page: Page): Promise<string> =>
  page.getByTestId('file-contents').evaluate((element) => element.textContent ?? '');

test('responds with 200 and a descriptive title', async ({ page }) => {
  const response = await page.goto(generatorPath);

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Design Token Generator/);
});

test('renders a theme for the default brand color', async ({ page }) => {
  await openGenerator(page);

  await expect(brandField(page)).toHaveValue('#4f46e5');
  await expect(preview(page)).toHaveAttribute('data-mode', 'light');
  expect(await appliedVariable(page, '--primary')).toMatch(/^oklch\(/);
  await expect(page.getByRole('group', { name: 'brand scale', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'neutral scale', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'brand-secondary scale' })).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: /^Contents of app\.css, \d+ lines$/ }),
  ).toBeVisible();
});

test('changing the brand color changes the preview and the stylesheet', async ({ page }) => {
  await openGenerator(page);

  const primaryBefore = await appliedVariable(page, '--primary');
  const stylesheetBefore = await fileText(page);

  await brandField(page).fill('#0d9488');

  await expect.poll(() => appliedVariable(page, '--primary')).not.toBe(primaryBefore);
  await expect.poll(() => fileText(page)).not.toBe(stylesheetBefore);
  expect(await fileText(page)).toContain('--color-brand-500');
});

test('an invalid hex shows a message inline and keeps the last theme', async ({ page }) => {
  await openGenerator(page);

  const defaultPrimary = await appliedVariable(page, '--primary');
  await brandField(page).fill('#0d9488');
  await expect.poll(() => appliedVariable(page, '--primary')).not.toBe(defaultPrimary);
  const primary = await appliedVariable(page, '--primary');

  await brandField(page).fill('#0d94');

  await expect(page.getByText('isn’t a complete hex color')).toBeVisible();
  await expect(brandField(page)).toHaveAttribute('aria-invalid', 'true');
  expect(await appliedVariable(page, '--primary')).toBe(primary);

  // Leaving the box discards the entry and shows the color the theme uses.
  await brandField(page).blur();
  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect(page.getByText('isn’t a complete hex color')).toHaveCount(0);
});

test('turning on the second color adds its scale and a harmony choice', async ({ page }) => {
  await openGenerator(page);

  await expect(page.getByLabel('Harmony', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'brand-secondary scale' })).toHaveCount(0);

  await page.getByRole('switch', { name: 'Second brand color' }).check();

  await expect(page.getByRole('group', { name: 'brand-secondary scale' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'brand-tertiary scale' })).toHaveCount(0);
  await expect(page.getByLabel('Harmony', { exact: true })).toBeVisible();

  await page.getByRole('switch', { name: 'Second brand color' }).uncheck();

  await expect(page.getByRole('group', { name: 'brand-secondary scale' })).toHaveCount(0);
});

test('the preview’s dark mode changes its variables and not the site’s theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openGenerator(page);

  const siteBefore = await page.evaluate(() => ({
    className: document.documentElement.className,
    background: getComputedStyle(document.body).backgroundColor,
  }));
  const backgroundBefore = await appliedVariable(page, '--background');

  await page.getByRole('radio', { name: 'Dark', exact: true }).check();

  await expect(preview(page)).toHaveAttribute('data-mode', 'dark');
  expect(await appliedVariable(page, '--background')).not.toBe(backgroundBefore);
  await expect(page.getByRole('region', { name: 'Contrast pairs in dark mode' })).toBeVisible();
  expect(
    await page.evaluate(() => ({
      className: document.documentElement.className,
      background: getComputedStyle(document.body).backgroundColor,
    })),
  ).toEqual(siteBefore);
});

test('at phone width no badge in the preview splits its label', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openGenerator(page);

  // A label that wraps has one box per line, so a badge on one line has exactly one.
  const brokenLabels = await preview(page).evaluate((stage) =>
    [...stage.querySelectorAll('.badge')]
      .filter((badge) => {
        const range = document.createRange();
        range.selectNodeContents(badge);
        return range.getClientRects().length !== 1;
      })
      .map((badge) => badge.textContent),
  );

  expect(await preview(page).locator('.badge').count()).toBeGreaterThan(0);
  expect(brokenLabels).toEqual([]);
});

test('no box in the preview bends a thick left border around a rounded corner', async ({
  page,
}) => {
  await openGenerator(page);

  // An accent bar is a left border wider than the top one. On a rounded box it curls around
  // both left corners, so a box with a bar has square left corners.
  const bentBars = await preview(page).evaluate((stage) =>
    [...stage.querySelectorAll('*')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const bar = parseFloat(style.borderLeftWidth) > parseFloat(style.borderTopWidth);
        const rounded =
          parseFloat(style.borderTopLeftRadius) > 0 || parseFloat(style.borderBottomLeftRadius) > 0;
        return bar && rounded;
      })
      .map((element) => element.className),
  );
  expect(bentBars).toEqual([]);
});

test('an invalid field’s message is plain text in the destructive color, set clear of the field', async ({
  page,
}) => {
  await openGenerator(page);
  const message = await preview(page).evaluate((stage) => {
    const error = stage.querySelector('.error-text');
    const input = error?.previousElementSibling;
    if (!error || !input) return null;
    const style = getComputedStyle(error);
    const probe = document.createElement('span');
    probe.style.color = 'var(--destructive)';
    stage.append(probe);
    const destructive = getComputedStyle(probe).color;
    probe.remove();
    return {
      borders: [
        style.borderLeftWidth,
        style.borderRightWidth,
        style.borderTopWidth,
        style.borderBottomWidth,
      ],
      isDestructive: style.color === destructive,
      gap: Math.round(error.getBoundingClientRect().top - input.getBoundingClientRect().bottom),
    };
  });
  expect(message).toEqual({
    borders: ['0px', '0px', '0px', '0px'],
    isDestructive: true,
    gap: 12,
  });
});

test('nothing in the preview picks up an outline from the site’s own stylesheet', async ({
  page,
}) => {
  await openGenerator(page);
  // The preview's class names share a page with the site's Tailwind utilities. One named
  // `outline` drew a 1px outline in the text color around the Outline button.
  const outlined = await preview(page).evaluate((stage) =>
    [...stage.querySelectorAll('*')]
      .filter((element) => getComputedStyle(element).outlineStyle !== 'none')
      .map((element) => element.className),
  );
  expect(outlined).toEqual([]);
});

test('the text above the preview sits clear of its frame', async ({ page }) => {
  await openGenerator(page);
  const gap = await preview(page).evaluate((stage) => {
    const above = stage.previousElementSibling;
    if (!above) return null;
    return Math.round(stage.getBoundingClientRect().top - above.getBoundingClientRect().bottom);
  });
  expect(gap).not.toBeNull();
  expect(gap).toBeGreaterThanOrEqual(12);
});

test('the preview grows with the page and is not a scroll area inside it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openGenerator(page);
  // The preview is far taller than the window. It must not get its own vertical scrollbar, which
  // traps the wheel and hides most of it behind a second scroll position.
  const scrollers = await preview(page).evaluate((stage) => {
    const found: string[] = [];
    for (let element: Element | null = stage; element && element !== document.body;) {
      const overflow = getComputedStyle(element).overflowY;
      if (
        (overflow === 'auto' || overflow === 'scroll') &&
        element.scrollHeight > element.clientHeight + 1
      ) {
        found.push(element.tagName);
      }
      element = element.parentElement;
    }
    return found;
  });
  expect(scrollers).toEqual([]);
  expect(
    await preview(page).evaluate((stage) => stage.getBoundingClientRect().height),
  ).toBeGreaterThan(800);
});

test('every checkbox and radio label is at least 24 pixels tall', async ({ page }) => {
  await openGenerator(page, '?secondary=derived');
  const short = await page.locator('main').evaluate((main) =>
    [...main.querySelectorAll('label')]
      .filter(
        (label) =>
          label.querySelector('input[type="checkbox"], input[type="radio"]') !== null ||
          (label.htmlFor !== '' &&
            document
              .getElementById(label.htmlFor)
              ?.matches('[role="switch"], input[type="checkbox"]')),
      )
      .map((label) => ({
        text: label.textContent?.trim().slice(0, 40),
        height: Math.round(label.getBoundingClientRect().height),
      }))
      .filter((label) => label.height < 24),
  );
  expect(short).toEqual([]);
});

test('no paragraph runs past 75 characters a line on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGenerator(page);
  // The page heading's introduction is the same on every experiment and is left out here.
  const longLines = await page.locator('main').evaluate((main) => {
    const longestLine = (paragraph: Element): number => {
      const perLine = new Map<number, number>();
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = node.textContent?.length ?? 0;
        for (let index = 0; index < length; index += 1) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          const box = range.getClientRects()[0];
          if (!box || box.width === 0) continue;
          const line = Math.round(box.top);
          perLine.set(line, (perLine.get(line) ?? 0) + 1);
        }
      }
      return Math.max(0, ...perLine.values());
    };
    return [...main.querySelectorAll('p, li')]
      .filter(
        (paragraph) =>
          paragraph.closest('header') === null &&
          paragraph.querySelector('p, li') === null &&
          (paragraph.textContent?.trim().length ?? 0) > 200,
      )
      .map((paragraph) => ({
        text: paragraph.textContent?.trim().slice(0, 40),
        characters: longestLine(paragraph),
      }))
      .filter((paragraph) => paragraph.characters > 75);
  });
  expect(longLines).toEqual([]);
});

test('at phone width every text field is at least 16 pixels, so a phone does not zoom in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openGenerator(page);
  const small = await page.locator('main').evaluate((main) =>
    [...main.querySelectorAll('input[type="text"], input:not([type]), textarea, select')]
      .map((field) => ({
        name: field.getAttribute('aria-label') ?? field.id,
        size: parseFloat(getComputedStyle(field).fontSize),
      }))
      .filter((field) => field.size < 16),
  );
  expect(small).toEqual([]);
});

test('the primitives file is JSON that holds the brand’s exact hex', async ({ page }) => {
  await openGenerator(page);
  const defaultPrimary = await appliedVariable(page, '--primary');
  await brandField(page).fill('#0d9488');
  await expect.poll(() => appliedVariable(page, '--primary')).not.toBe(defaultPrimary);

  await selectFile(page, 'primitives');
  await expect(
    page.getByRole('region', { name: /^Contents of primitives\.tokens\.json/ }),
  ).toBeVisible();

  const text = await fileText(page);
  const document = JSON.parse(text) as { color: Record<string, unknown> };

  expect(Object.keys(document.color)).toContain('brand');
  expect(text.toLowerCase()).toContain('"hex": "#0d9488"');
  await expect(page.getByRole('button', { name: 'Download primitives.tokens.json' })).toBeVisible();
});

test('a link with the configuration reproduces it', async ({ page }) => {
  await openGenerator(page, '?brand=0d9488&radius=0.25');

  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect.poll(() => appliedVariable(page, '--radius')).toContain('0.25');
  await expect(page.getByTestId('link-notice')).toHaveCount(0);
});

test('the address follows the settings', async ({ page }) => {
  await openGenerator(page);

  await brandField(page).fill('#0d9488');

  await expect(page).toHaveURL(/[?&]brand=0d9488(&|$)/);
});

test('a link that cannot be read shows a notice and the defaults', async ({ page }) => {
  await openGenerator(page, '?brand=teal');

  await expect(page.getByTestId('link-notice')).toContainText('could not be read');
  await expect(brandField(page)).toHaveValue('#4f46e5');
});

test('states the verdict in words and changes it for a pale brand color', async ({ page }) => {
  await openGenerator(page);

  await expect(page.getByTestId('verdict')).toHaveText(
    'Every required contrast check passes in light and dark mode.',
  );
  await expect(page.getByTestId('verdict-tone')).toHaveText('Looks good');

  await brandField(page).fill('#ffff99');

  await expect(page.getByTestId('verdict')).toContainText('Primary buttons will not stand out');
  await expect(page.getByTestId('verdict-tone')).toHaveText('Worth a look');
  await expect(page.getByTestId('verdict-steps')).toContainText('darker brand color');
});

test('pasted hex colors set the brand and the extra colors', async ({ page }) => {
  await openGenerator(page);

  await page.getByLabel('Paste a :root block or a list of hex colors').fill('#0d9488 #f59e0b');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect(page.getByRole('switch', { name: 'Second brand color' })).toBeChecked();
  await expect(page.getByTestId('paste-result')).toContainText('Applied brand color');
});

test('a pasted :root block sets the brand color and the radius', async ({ page }) => {
  await openGenerator(page);

  await page
    .getByLabel('Paste a :root block or a list of hex colors')
    .fill(':root { --primary: #0d9488; --radius: 0.25rem; }');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect.poll(() => appliedVariable(page, '--radius')).toContain('0.25');
});

test('a paste that cannot be read says so and keeps the theme', async ({ page }) => {
  await openGenerator(page);

  await page.getByLabel('Paste a :root block or a list of hex colors').fill('no colors here');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(page.getByTestId('paste-result')).toContainText('Nothing in that could be read');
  await expect(brandField(page)).toHaveValue('#4f46e5');
});

test('loading the sample puts the default theme back', async ({ page }) => {
  await openGenerator(page, '?brand=0d9488');
  await expect(brandField(page)).toHaveValue('#0d9488');

  await page.getByRole('button', { name: 'Load the sample' }).click();

  await expect(brandField(page)).toHaveValue('#4f46e5');
  await expect(page.getByText('Loaded the sample theme.')).toBeVisible();
});

test('the default theme has no failing contrast row, in either mode', async ({ page }) => {
  await openGenerator(page);

  for (const mode of ['light', 'dark'] as const) {
    await page
      .getByRole('radio', { name: mode === 'light' ? 'Light' : 'Dark', exact: true })
      .check();
    await expect(
      page.getByRole('region', { name: `Contrast pairs in ${mode} mode` }),
    ).toBeVisible();

    const table = page.getByTestId('contrast-table');

    expect(await table.getByRole('row').count()).toBeGreaterThan(5);
    // Every row says "Passes", or says an advisory pair falls short. None says "Fails".
    await expect(table.getByText('Fails', { exact: true })).toHaveCount(0);
  }
});

test.describe('as WebMCP tools', () => {
  type Summary = {
    ok: boolean;
    brand: { hex: string };
    scales: string[];
    error?: string;
  };

  const openWithTools = async (page: Page): Promise<void> => {
    await installModelContext(page);
    await openGenerator(page);
    await expect.poll(async () => (await listTools(page)).length).toBe(14);
  };

  test('lists the tools, and at least one only reads', async ({ page }) => {
    await openWithTools(page);

    const tools = await listTools(page);

    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'design_tokens_get_theme',
        'design_tokens_get_output_file',
        'design_tokens_get_contrast_report',
        'design_tokens_set_brand_color',
        'design_tokens_reset_theme',
      ]),
    );
    expect(tools.filter((tool) => tool.annotations?.readOnlyHint)).toHaveLength(3);
  });

  test('an agent reads the theme', async ({ page }) => {
    await openWithTools(page);

    const theme = await callTool<Summary>(page, 'design_tokens_get_theme');

    expect(theme.ok).toBe(true);
    expect(theme.brand.hex).toBe('#4f46e5');
    expect(theme.scales).toContain('brand');
  });

  test('an agent sets the brand color and the page changes', async ({ page }) => {
    await openWithTools(page);
    const primaryBefore = await appliedVariable(page, '--primary');

    const result = await callTool<Summary>(page, 'design_tokens_set_brand_color', {
      color: '#0d9488',
    });

    expect(result.brand.hex).toBe('#0d9488');
    await expect(brandField(page)).toHaveValue('#0d9488');
    expect(await appliedVariable(page, '--primary')).not.toBe(primaryBefore);
    await expect(page).toHaveURL(/brand=0d9488/);
  });

  test('an agent reads a file that matches the one the page shows', async ({ page }) => {
    await openWithTools(page);

    const file = await callTool<{ ok: boolean; content: string }>(
      page,
      'design_tokens_get_output_file',
      { file: 'stylesheet' },
    );

    expect(file.ok).toBe(true);
    expect(file.content).toBe(await fileText(page));
  });

  test('an agent turns on the third color and the page shows its scale', async ({ page }) => {
    await openWithTools(page);

    await callTool(page, 'design_tokens_set_extra_brand_color', {
      which: 'tertiary',
      mode: 'derived',
      harmony: 'triadic',
    });

    await expect(page.getByRole('group', { name: 'brand-tertiary scale' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Third brand color' })).toBeChecked();
  });

  test('an agent switches the preview to dark', async ({ page }) => {
    await openWithTools(page);

    await callTool(page, 'design_tokens_set_preview_mode', { mode: 'dark' });

    await expect(preview(page)).toHaveAttribute('data-mode', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
  });

  test('an agent that sends a bad color is told why, and the theme stays', async ({ page }) => {
    await openWithTools(page);
    const primaryBefore = await appliedVariable(page, '--primary');

    const answer = await callTool<Summary>(page, 'design_tokens_set_brand_color', {
      color: 'teal',
    });

    expect(answer.ok).toBe(false);
    expect(answer.error).toContain('color');
    expect(await appliedVariable(page, '--primary')).toBe(primaryBefore);
    await expect(brandField(page)).toHaveValue('#4f46e5');
  });

  test('an agent resets the theme', async ({ page }) => {
    await openWithTools(page);

    await callTool(page, 'design_tokens_set_brand_color', { color: '#0d9488' });
    await expect(brandField(page)).toHaveValue('#0d9488');
    await callTool(page, 'design_tokens_reset_theme');

    await expect(brandField(page)).toHaveValue('#4f46e5');
  });
});
