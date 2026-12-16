import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  ANALYTICS_REPORTING_ORIGIN,
  ANALYTICS_SCRIPT_ORIGIN,
} from '@stevekinney/utilities/response-headers';

import { openExperiment } from './helpers/open-experiment';
import { installModelContext, listTools, toolRefusals } from './helpers/web-mcp';

// Every experiment folder gets these checks without adding anything here. An
// experiment's own spec covers its behavior; this one covers the contract
// every experiment shares.
const experimentsDirectory = fileURLToPath(new URL('../src/routes/experiments/', import.meta.url));

const slugs = readdirSync(experimentsDirectory, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() && existsSync(`${experimentsDirectory}${entry.name}/+page.svelte`),
  )
  .map((entry) => entry.name)
  .sort();

/** Collects console errors and uncaught exceptions for the rest of the test. */
const watchForErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`uncaught: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // Cloudflare injects its analytics beacon into pages it serves from the proxied zone. It
    // reports to an origin that refuses a test host, and the browser logs the refusal. The beacon
    // is not the page under test, so its errors are not the page's.
    if (message.location().url.startsWith(ANALYTICS_REPORTING_ORIGIN)) return;
    if (message.location().url.startsWith(ANALYTICS_SCRIPT_ORIGIN)) return;
    errors.push(`console: ${message.text()}`);
  });

  return errors;
};

const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the main navigation links to the experiments index', async ({ page }) => {
  await page.goto('/');

  const navigation = page.getByRole('navigation', { name: 'Main Navigation' });
  await expect(navigation.getByRole('link', { name: 'Experiments' })).toHaveAttribute(
    'href',
    '/experiments',
  );
});

test('the experiments index lists every experiment', async ({ page }) => {
  const response = await page.goto('/experiments');

  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: 'Experiments' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Related experiments' })).toHaveCount(0);

  const listed = await page
    .getByRole('main')
    .locator('a[href^="/experiments/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

  expect(listed.sort()).toEqual(slugs.map((slug) => `/experiments/${slug}`));
});

test('experiment cards render package names and code references in monospace', async ({ page }) => {
  await page.goto('/experiments');

  for (const reference of ['shadcn/ui', 'stdin', 'stdout', 'SKILL.md']) {
    const code = page
      .getByRole('main')
      .locator('article code')
      .getByText(reference, { exact: true });
    await expect(code).toBeVisible();
    await expect(code).toHaveCSS('font-family', /monospace/);
  }

  await page.goto('/experiments/design-tokens');
  const packageReferences = page
    .getByRole('main')
    .locator('header code')
    .getByText('shadcn/ui', { exact: true });
  await expect(packageReferences).toHaveCount(2);
  for (const reference of await packageReferences.all()) {
    await expect(reference).toBeVisible();
    await expect(reference).toHaveCSS('font-family', /monospace/);
  }
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /and shadcn\/ui app/,
  );
});

for (const slug of slugs) {
  const path = `/experiments/${slug}`;

  test.describe(path, () => {
    test('loads under its registered title and hydrates without errors', async ({ page }) => {
      // The index link carries the title from the experiment's `experiment.ts`.
      await page.goto('/experiments');
      const title = (await page.getByRole('main').locator(`a[href="${path}"]`).textContent())
        ?.trim()
        .replace(/\s+/g, ' ');
      expect(title).toBeTruthy();

      const errors = watchForErrors(page);
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');

      expect(await page.title()).toContain(title);
      // The wordmark is not a heading, so the whole page has one `h1`, inside `main`.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
      expect(errors).toEqual([]);
    });

    test('loads every lazy section, leaving no placeholder behind', async ({ page }) => {
      await openExperiment(page, path);

      await expect(page.locator('main [data-lazy-placeholder]')).toHaveCount(0);
    });

    test('ends with links to two or three other experiments, once', async ({ page }) => {
      await openExperiment(page, path);

      const related = page.getByRole('navigation', { name: 'Related experiments' });
      await expect(related).toHaveCount(1);

      const hrefs = await related
        .getByRole('link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      expect(hrefs.length).toBeGreaterThanOrEqual(2);
      expect(hrefs.length).toBeLessThanOrEqual(3);
      for (const href of hrefs) {
        expect(href).not.toBe(path);
        expect(slugs.map((other) => `/experiments/${other}`)).toContain(href);
      }
    });

    test('lets the keyboard reach every scrolling region it shows', async ({ page }) => {
      await openExperiment(page, path);

      const unreachable = await page.evaluate(() =>
        [...document.querySelectorAll('main [role="region"]')]
          .filter((region) => {
            const style = getComputedStyle(region);
            const scrolls = /auto|scroll/.test(style.overflowX + style.overflowY);
            return scrolls && region.getAttribute('tabindex') !== '0';
          })
          .map((region) => region.getAttribute('aria-label') ?? region.id),
      );
      expect(unreachable).toEqual([]);
    });

    test('offers its actions to an agent as WebMCP tools, and takes them back', async ({
      page,
    }) => {
      const errors = watchForErrors(page);
      await installModelContext(page);
      await openExperiment(page, path);

      const prefix = `${slug.replaceAll('-', '_')}_`;
      await expect.poll(async () => (await listTools(page)).length).toBeGreaterThan(0);

      const tools = await listTools(page);
      for (const tool of tools) {
        expect(tool.name.startsWith(prefix), tool.name).toBe(true);
        expect(tool.title, tool.name).toBeTruthy();
        expect(tool.description.length, tool.name).toBeGreaterThan(40);
        expect(tool.inputSchema, tool.name).toMatchObject({ type: 'object' });
      }
      // At least one tool reads the page's current answer without changing anything.
      expect(tools.some((tool) => tool.annotations?.readOnlyHint)).toBe(true);
      expect(await toolRefusals(page)).toEqual([]);

      // Leaving by a client-side navigation unregisters them. A full page load would also empty
      // the list, by replacing the stand-in, so a marker on the window proves there wasn't one.
      await page.evaluate(() => {
        (window as unknown as { samePage?: boolean }).samePage = true;
      });
      await page
        .getByRole('navigation', { name: 'Main Navigation' })
        .getByRole('link', { name: 'Experiments' })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: 'Experiments' })).toBeVisible();
      await expect.poll(() => listTools(page)).toEqual([]);
      expect(
        await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage),
      ).toBe(true);
      expect(errors).toEqual([]);
    });

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`never scrolls sideways at 360 pixels wide in ${colorScheme} mode`, async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        await page.emulateMedia({ colorScheme });
        await openExperiment(page, path);

        expect(await horizontalOverflow(page)).toBe(0);
      });
    }
  });
}

test.describe('file drop zones', () => {
  const path = '/experiments/model-calculator';

  test('start open, and remember being closed', async ({ page }) => {
    await openExperiment(page, path);

    const toggle = page.getByRole('button', { name: 'Hide file controls' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Choose files' })).toBeVisible();
    await expect(
      page.getByText('Files are read in your browser. Nothing is uploaded.'),
    ).toBeVisible();

    await toggle.click();
    await expect(page.getByRole('button', { name: 'Choose files' })).toBeHidden();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByRole('button', { name: 'Show file controls' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(page.getByRole('button', { name: 'Choose files' })).toBeHidden();
  });
});
