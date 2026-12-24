import { readFile } from 'node:fs/promises';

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
  await expect(page.getByLabel('Choose a file', { exact: true })).toBeVisible();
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

/** One button of the Light and Dark pair beside the preview. The contrast report has its own. */
const previewModeButton = (page: Page, name: 'Light' | 'Dark'): Locator =>
  page.getByRole('group', { name: 'Preview mode' }).getByRole('button', { name, exact: true });

/** Opens the folded paste box in the colors section and returns its text box. */
const openPasteBox = async (page: Page): Promise<Locator> => {
  await page.getByTestId('paste-theme').locator('summary').click();

  return page.getByLabel('A :root block or a list of hex colors');
};

/** The top edge of an element on the page, whatever the scroll position. */
const pageTop = (locator: Locator): Promise<number> =>
  locator.evaluate((element) => Math.round(element.getBoundingClientRect().top + window.scrollY));

const selectFile = (page: Page, id: string): Promise<string[]> =>
  page.getByLabel('Choose a file', { exact: true }).selectOption(id);

const fileText = (page: Page): Promise<string> =>
  page.getByTestId('file-contents').evaluate((element) => element.textContent ?? '');

test('responds with 200 and a descriptive title', async ({ page }) => {
  const response = await page.goto(generatorPath);

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Design Token Generator/);
});

test('renders a theme for the default brand color', async ({ page }) => {
  await openGenerator(page);

  await expect(brandField(page)).toHaveValue('#4338ca');
  await expect(preview(page)).toHaveAttribute('data-mode', 'light');
  expect(await appliedVariable(page, '--primary')).toMatch(/^oklch\(/);
  await expect(page.getByRole('group', { name: 'brand scale', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'neutral scale', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'brand-secondary scale' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Preview of app.css' })).toBeVisible();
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

  await previewModeButton(page, 'Dark').click();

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

test('no long paragraph is wider than the page’s introduction', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGenerator(page);
  // Every experiment holds its prose to the introduction's width. A paragraph that ran the full
  // 1,376 pixels of this page was the defect; one that stopped at 460 beside it was the next.
  const tooWide = await page.locator('main').evaluate((main) => {
    const measure = main.querySelector('.introduction')?.getBoundingClientRect().width ?? 0;

    return [...main.querySelectorAll('p, li')]
      .filter(
        (paragraph) =>
          paragraph.closest('header') === null &&
          paragraph.closest('[data-testid="theme-preview"]') === null &&
          paragraph.querySelector('p, li') === null &&
          (paragraph.textContent?.trim().length ?? 0) > 200,
      )
      .map((paragraph) => ({
        text: paragraph.textContent?.trim().slice(0, 40),
        width: Math.round(paragraph.getBoundingClientRect().width),
        measure: Math.round(measure),
      }))
      .filter((paragraph) => paragraph.measure === 0 || paragraph.width > paragraph.measure + 1);
  });
  expect(tooWide).toEqual([]);
});

test('the files come right after the preview, ahead of the scales and the report', async ({
  page,
}) => {
  await openGenerator(page);

  const files = await pageTop(page.getByRole('heading', { name: 'Files', exact: true }));
  const scales = await pageTop(page.getByRole('heading', { name: 'Scales', exact: true }));
  const report = await pageTop(page.getByRole('heading', { name: 'Contrast report' }));

  expect(await pageTop(preview(page))).toBeLessThan(files);
  expect(files).toBeLessThan(scales);
  expect(scales).toBeLessThan(report);

  await page
    .getByRole('paragraph')
    .filter({ hasText: 'Pick a brand color' })
    .getByRole('link', {
      name: 'Files',
      exact: true,
    })
    .click();
  await expect(page.getByRole('heading', { name: 'Files', exact: true })).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Design Tokens Community Group' })).toHaveAttribute(
    'href',
    'https://www.designtokens.org/',
  );
});

test('at phone width the preview follows the brand color, ahead of the other controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openGenerator(page);

  const previewTop = await pageTop(page.getByRole('heading', { name: 'Live preview' }));

  expect(await pageTop(brandField(page))).toBeLessThan(previewTop);
  expect(previewTop).toBeLessThan(
    await pageTop(page.getByRole('heading', { name: 'Neutral, shape, and spacing' })),
  );
});

test('at phone width the contrast report shows every column without scrolling sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openGenerator(page);
  await page.getByRole('button', { name: /^Show all \d+ pairs$/ }).click();

  const region = page.getByRole('region', { name: 'Contrast pairs in light mode' });
  const overflow = await region.evaluate((element) => element.scrollWidth - element.clientWidth);
  const lastColumn = await page
    .getByTestId('contrast-table')
    .getByRole('columnheader', { name: 'Result' })
    .evaluate((cell) => Math.round(cell.getBoundingClientRect().right));

  expect(overflow).toBeLessThanOrEqual(1);
  expect(lastColumn).toBeLessThanOrEqual(375);
});

test('the report leads with the pairs that fall short and keeps the rest one click away', async ({
  page,
}) => {
  await openGenerator(page);
  const table = page.getByTestId('contrast-table');

  // The default theme has an advisory border under its ratio, and a heading row above it.
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByText('Falls short', { exact: true })).toHaveCount(1);
  await expect(table.getByText('Passes', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: /^Show all \d+ pairs$/ }).click();

  expect(await table.getByRole('row').count()).toBeGreaterThan(5);
  await expect(table.getByRole('row').nth(1)).toContainText('Falls short');
});

test('the contrast report has its own Light and Dark switch', async ({ page }) => {
  await openGenerator(page);

  await page
    .getByRole('group', { name: 'Contrast report mode' })
    .getByRole('button', { name: 'Dark', exact: true })
    .click();

  await expect(page.getByRole('region', { name: 'Contrast pairs in dark mode' })).toBeVisible();
  // One mode drives both, so the preview above shows what the report now measures.
  await expect(preview(page)).toHaveAttribute('data-mode', 'dark');
  await expect(previewModeButton(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');
});

test('a switch is drawn as a switch, not as a checkbox', async ({ page }) => {
  await openGenerator(page);

  const drawn = await page
    .getByRole('switch', { name: 'Second brand color' })
    .evaluate((element) => {
      const box = element.getBoundingClientRect();

      return {
        appearance: getComputedStyle(element).appearance,
        wide: box.width >= box.height * 1.5,
        thumb: getComputedStyle(element, '::before').content !== 'none',
      };
    });

  expect(drawn).toEqual({ appearance: 'none', wide: true, thumb: true });
});

test('the common colors stay folded until someone opens them', async ({ page }) => {
  await openGenerator(page);

  await expect(page.getByRole('group', { name: 'red scale', exact: true })).toHaveCount(0);

  await page.getByTestId('common-scales').locator('summary').click();

  await expect(page.getByRole('group', { name: 'red scale', exact: true })).toBeVisible();
});

test('the preview says which first-choice font the device lacks', async ({ page }) => {
  await openGenerator(page);

  await page.getByLabel('Sans font', { exact: true }).selectOption('custom');
  const stack = page.getByLabel('Sans font stack', { exact: true });
  await stack.fill("'No Such Font 9x7', sans-serif");

  await expect(
    page.getByTestId('font-fallback').filter({ hasText: 'No Such Font 9x7' }),
  ).toContainText('Using sans-serif.');

  await stack.fill('sans-serif');

  await expect(page.getByTestId('font-fallback').filter({ hasText: 'No Such Font' })).toHaveCount(
    0,
  );
});

test('one missing font named by two roles, with different fallbacks, gets a line for each', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openGenerator(page);

  await page.getByLabel('Sans font', { exact: true }).selectOption('custom');
  await page.getByLabel('Sans font stack').fill("'No Such Font 9x7', sans-serif");
  await page.getByLabel('Heading font', { exact: true }).selectOption('custom');
  await page.getByLabel('Heading font stack').fill("'No Such Font 9x7', serif");

  const lines = page.getByTestId('font-fallback').filter({ hasText: 'No Such Font 9x7' });
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toContainText('Using sans-serif.');
  await expect(lines.nth(1)).toContainText('Using serif.');
  expect(errors).toEqual([]);
});

test('system fonts are the default and a selected Google font previews and exports', async ({
  page,
}) => {
  await openGenerator(page);
  await expect.poll(() => appliedVariable(page, '--font-sans')).toBe('system-ui, sans-serif');
  await expect(page.getByTestId('font-fallback')).toHaveCount(0);
  const heading = page.getByLabel('Heading font', { exact: true });
  await heading.selectOption({ label: 'Source Serif 4' });

  await expect.poll(() => appliedVariable(page, '--font-heading')).toBe("'Source Serif 4', serif");
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts].some(
          (font) =>
            font.family.replaceAll('"', '') === 'Source Serif 4' && font.status === 'loaded',
        ),
      ),
    )
    .toBe(true);
  await expect(page.getByTestId('font-fallback')).toHaveCount(0);
  await expect(page.getByTestId('file-contents')).toContainText(
    'family=Source+Serif+4:wght@200..900',
  );

  await expect(page).toHaveURL(/[?&]heading=/);
  await page.reload();
  await expect(heading).toHaveValue("'Source Serif 4', serif");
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
    page.getByRole('region', { name: 'Preview of primitives.tokens.json' }),
  ).toBeVisible();

  const text = await fileText(page);
  const document = JSON.parse(text) as { color: Record<string, unknown> };

  expect(Object.keys(document.color)).toContain('brand');
  expect(text.toLowerCase()).toContain('"hex": "#0d9488"');
  await expect(page.getByRole('button', { name: 'Download primitives.tokens.json' })).toBeVisible();
});

test('file previews highlight CSS and JSON while copy and download preserve the source', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openGenerator(page);
  const code = page.getByTestId('file-contents');
  const syntaxColors = () =>
    code.evaluate(
      (element) =>
        new Set(
          [...element.querySelectorAll('code span')]
            .slice(0, 80)
            .map((token) => getComputedStyle(token).color),
        ).size,
    );

  for (const [id, name, source] of [
    ['stylesheet', 'app.css', '@theme inline'],
    ['primitives', 'primitives.tokens.json', '"$value"'],
  ]) {
    await selectFile(page, id);
    await expect(code).toContainText(source);
    await expect.poll(syntaxColors).toBeGreaterThan(1);

    const contents = await fileText(page);
    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(contents);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `Download ${name}` }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(name);
    expect(await readFile(await download.path(), 'utf8')).toBe(contents);
  }
});

test('both setup prompts copy the current theme and instructions for the target project', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openGenerator(page);
  await page.getByLabel('Sans font', { exact: true }).selectOption({ label: 'Inter' });
  await expect(page.getByTestId('file-contents')).toContainText('family=Inter:wght@100..900');
  const stylesheet = await fileText(page);
  const readClipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await page.getByText('Setup prompts', { exact: true }).click();
  await page.getByRole('button', { name: 'Copy Tailwind and shadcn/ui prompt' }).click();
  await expect(page.getByTestId('copy-status')).toContainText('Copied the Tailwind');
  const tailwind = await readClipboard();
  expect(tailwind).toContain('Inspect the repository first');
  expect(tailwind).toContain(stylesheet);

  await page.getByRole('button', { name: 'Copy design tokens prompt' }).click();
  await expect(page.getByTestId('copy-status')).toContainText('Copied the design tokens');
  const portable = await readClipboard();
  expect(portable).toContain('the token aliases resolve');
  expect(portable).toContain('family=Inter:wght@100..900');
  for (const [id, fileName] of [
    ['primitives', 'primitives.tokens.json'],
    ['light', 'light.tokens.json'],
    ['dark', 'dark.tokens.json'],
    ['resolver', 'theme.resolver.json'],
  ]) {
    await selectFile(page, id);
    await expect(page.getByRole('region', { name: `Preview of ${fileName}` })).toBeVisible();
    expect(portable).toContain(`## ${fileName}\n\n\`\`\`json\n${await fileText(page)}\`\`\``);
  }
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
  await expect(brandField(page)).toHaveValue('#4338ca');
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

for (const width of [375, 1280]) {
  test(`live contrast feedback keeps the picker and preview in place at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openGenerator(page);

    const picker = page.getByLabel('Brand color picker', { exact: true });
    const verdict = page.getByTestId('verdict');
    const contrastPanel = page.getByRole('region', { name: 'Contrast verdict' });
    const previewBounds = await preview(page).boundingBox();
    const contrastBounds = await contrastPanel.boundingBox();
    if (!previewBounds || !contrastBounds)
      throw new Error('The preview or contrast verdict is hidden');
    const gap = contrastBounds.y - (previewBounds.y + previewBounds.height);

    expect(contrastBounds.x).toBeCloseTo(previewBounds.x, 0);
    expect(contrastBounds.width).toBeCloseTo(previewBounds.width, 0);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(32);

    const editorPositions = () => Promise.all([pageTop(picker), pageTop(preview(page))]);
    const initialPositions = await editorPositions();

    await picker.fill('#ffff99');
    await expect(verdict).toContainText('Primary buttons will not stand out');
    expect(await editorPositions()).toEqual(initialPositions);

    await picker.fill('#4338ca');
    await expect(verdict).toContainText('Every required contrast check passes');
    expect(await editorPositions()).toEqual(initialPositions);
  });
}

test('the former sample exposes a Nova hover failure from the brand field', async ({ page }) => {
  await openGenerator(page);

  await brandField(page).fill('#4f46e5');

  await expect(page.getByTestId('verdict-tone')).toHaveText('Needs a fix');
  await expect(page.getByTestId('verdict-steps')).toContainText('Nova primary button on hover');
  await expect(page.getByTestId('contrast-table').getByRole('row').nth(1)).toContainText('4.01:1');
});

test('the first screen holds the brand color and the start of the preview', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openGenerator(page);

  // A paste box and an answer panel once filled this screen, with the brand color 1,050 pixels
  // down. The paste box is folded into the colors section now.
  expect(await pageTop(brandField(page))).toBeLessThan(800);
  expect(await pageTop(page.getByRole('heading', { name: 'Live preview' }))).toBeLessThan(800);
  await expect(page.getByLabel('A :root block or a list of hex colors')).toBeHidden();
});

test('pasted hex colors set the brand and the extra colors', async ({ page }) => {
  await openGenerator(page);

  const pasted = await openPasteBox(page);
  await pasted.fill('#0d9488 #f59e0b');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(pasted).toHaveValue('#0d9488 #f59e0b');
  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect(page.getByRole('switch', { name: 'Second brand color' })).toBeChecked();
  await expect(page.getByTestId('paste-message')).toContainText('Applied brand color');
});

test('a pasted :root block sets the brand color and the radius', async ({ page }) => {
  await openGenerator(page);

  await (await openPasteBox(page)).fill(':root { --primary: #0d9488; --radius: 0.25rem; }');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(brandField(page)).toHaveValue('#0d9488');
  await expect.poll(() => appliedVariable(page, '--radius')).toContain('0.25');
});

test('a paste that cannot be read says so and keeps the theme', async ({ page }) => {
  await openGenerator(page);

  await (await openPasteBox(page)).fill('no colors here');
  await page.getByRole('button', { name: 'Apply to the theme' }).click();

  await expect(page.getByTestId('paste-error')).toContainText('Nothing in that could be read');
  await expect(brandField(page)).toHaveValue('#4338ca');
});

test('loading the sample puts the default theme back', async ({ page }) => {
  await openGenerator(page, '?brand=0d9488');
  await expect(brandField(page)).toHaveValue('#0d9488');

  await page.getByRole('button', { name: 'Load the sample' }).click();

  await expect(brandField(page)).toHaveValue('#4338ca');
  await expect(page.getByText('Loaded the sample theme.')).toBeVisible();
});

test('the default theme has no failing contrast row, in either mode', async ({ page }) => {
  await openGenerator(page);
  // The report opens on the pairs that fall short. This test reads every pair.
  await page.getByRole('button', { name: /^Show all \d+ pairs$/ }).click();

  for (const mode of ['light', 'dark'] as const) {
    await previewModeButton(page, mode === 'light' ? 'Light' : 'Dark').click();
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
    expect(theme.brand.hex).toBe('#4338ca');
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
    await expect(previewModeButton(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');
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
    await expect(brandField(page)).toHaveValue('#4338ca');
  });

  test('an agent resets the theme', async ({ page }) => {
    await openWithTools(page);

    await callTool(page, 'design_tokens_set_brand_color', { color: '#0d9488' });
    await expect(brandField(page)).toHaveValue('#0d9488');
    await callTool(page, 'design_tokens_reset_theme');

    await expect(brandField(page)).toHaveValue('#4338ca');
  });
});
