import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  PLAYGROUND_CACHE_CONTROL,
  PLAYGROUND_CONTENT_SECURITY_POLICY,
  PLAYGROUND_URL_PREFIX,
} from '@stevekinney/utilities/tailwind-playground-policy';
import type {
  PlaygroundManifest,
  PlaygroundManifestEntry,
} from '@stevekinney/utilities/tailwind-playground-types';

import { withSiteDarkPage } from './tailwind-playground-dark-mode';

const websiteDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(websiteDirectory, '.generated', 'playgrounds', 'manifest.json');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isManifestEntry = (value: unknown): value is PlaygroundManifestEntry => {
  if (!isRecord(value)) return false;
  return (
    typeof value.sourcePath === 'string' &&
    Number.isInteger(value.ordinal) &&
    typeof value.sourceFingerprint === 'string' &&
    Number.isInteger(value.height) &&
    ['light', 'dark', 'system'].includes(String(value.theme)) &&
    typeof value.title === 'string' &&
    typeof value.src === 'string' &&
    typeof value.cssSrc === 'string'
  );
};

const loadManifest = (): PlaygroundManifest => {
  const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.examples)) {
    throw new Error(`Tailwind playground manifest has an unsupported shape: ${manifestPath}`);
  }
  if (!parsed.examples.every(isManifestEntry)) {
    throw new Error(`Tailwind playground manifest contains an unsupported entry: ${manifestPath}`);
  }
  return parsed as PlaygroundManifest;
};

const manifestEntry = (sourcePath: string, ordinal: number): PlaygroundManifestEntry => {
  const entry = loadManifest().examples.find(
    (candidate) => candidate.sourcePath === sourcePath && candidate.ordinal === ordinal,
  );
  if (!entry) throw new Error(`Missing playground manifest entry for ${sourcePath}#${ordinal}`);
  return entry;
};

const courseRoute = (sourcePath: string): string => `/${sourcePath.replace(/\.md$/, '')}`;

const iframeSelector = (entry: PlaygroundManifestEntry): string => `iframe[src="${entry.src}"]`;

const playgroundFrame = (page: Page, entry: PlaygroundManifestEntry) =>
  page.frameLocator(iframeSelector(entry));

/**
 * Resolves once the example's stylesheet has been applied. The first iframe to ask for a
 * stylesheet waits on the network for it, and the markup is in the document, unstyled, before it
 * arrives.
 */
const openPlaygroundFrame = async (page: Page, entry: PlaygroundManifestEntry) => {
  await page.locator(iframeSelector(entry)).scrollIntoViewIfNeeded();
  const frame = playgroundFrame(page, entry);
  await expect
    .poll(() =>
      frame
        .locator('link[rel="stylesheet"]')
        .evaluate((link: HTMLLinkElement) => link.sheet !== null),
    )
    .toBe(true);
  return frame;
};

const normalizedColor = async (page: Page, value: string): Promise<string> =>
  page.evaluate((color) => {
    const element = document.createElement('span');
    element.style.color = color;
    document.body.append(element);
    const normalized = getComputedStyle(element).color;
    element.remove();
    return normalized;
  }, value);

const measurePlayground = async (
  page: Page,
  entry: PlaygroundManifestEntry,
): Promise<{ iframeHeight: number; nextTop: number | null }> => {
  return page.locator(iframeSelector(entry)).evaluate((iframe) => {
    const rectangle = iframe.getBoundingClientRect();
    const nextElement = iframe.closest('figure')?.nextElementSibling;
    return {
      iframeHeight: rectangle.height,
      nextTop: nextElement?.getBoundingClientRect().top ?? null,
    };
  });
};

/**
 * Resolves once every stylesheet the page links has been applied. `domcontentloaded` does not
 * wait for stylesheets when nothing after them needs their result, and nothing is painted until
 * they arrive, so layout read before this point is the browser's default styling (an iframe's
 * `height` attribute plus a 2px inset border in a content box) rather than anything a reader sees.
 */
const waitForStylesheets = async (page: Page): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
        return links.length > 0 && links.every((link) => link.sheet !== null);
      }),
    )
    .toBe(true);
};

test.describe('static Tailwind playground iframes', () => {
  test('render with static iframe links, authored loading strategy, and locked sandboxing', async ({
    page,
  }) => {
    const firstEntry = manifestEntry('courses/tailwind/building-a-button.md', 0);

    await page.goto(courseRoute(firstEntry.sourcePath));

    const playgrounds = page.locator('[data-tailwind-playground]');
    await expect(playgrounds).toHaveCount(5);
    await expect(playgrounds.first()).not.toHaveAttribute('data-tailwind-playground-html', /./);

    const iframes = page.locator('iframe[src^="/generated/playgrounds/"]');
    await expect(iframes).toHaveCount(5);
    await expect(iframes.first()).toHaveAttribute('src', firstEntry.src);
    await expect(iframes.first()).toHaveAttribute('title', firstEntry.title);
    await expect(iframes.first()).toHaveAttribute('loading', 'eager');
    await expect(iframes.nth(1)).toHaveAttribute('loading', 'lazy');
    await expect(iframes.nth(4)).toHaveAttribute('loading', 'lazy');

    for (const iframe of await iframes.all()) {
      await expect(iframe).toHaveAttribute('sandbox', 'allow-forms');
      await expect(iframe).not.toHaveAttribute('sandbox', /allow-scripts/);
      await expect(iframe).not.toHaveAttribute('sandbox', /allow-same-origin/);
    }

    await expect(page.getByRole('link', { name: 'Open example' }).first()).toHaveAttribute(
      'href',
      firstEntry.src,
    );
  });

  test('serves standalone iframe documents with the required response policy', async ({
    request,
  }) => {
    const entry = manifestEntry('courses/tailwind/building-a-button.md', 0);

    expect(entry.src).toMatch(new RegExp(`^${PLAYGROUND_URL_PREFIX}[a-f0-9]{64}\\.html$`));
    expect(entry.cssSrc).toMatch(new RegExp(`^${PLAYGROUND_URL_PREFIX}[a-f0-9]{64}\\.css$`));

    const [documentResponse, stylesheetResponse] = await Promise.all([
      request.get(entry.src),
      request.get(entry.cssSrc),
    ]);

    expect(documentResponse.status()).toBe(200);
    expect(stylesheetResponse.status()).toBe(200);
    expect(documentResponse.headers()['content-security-policy']).toBe(
      PLAYGROUND_CONTENT_SECURITY_POLICY,
    );
    expect(documentResponse.headers()['x-frame-options']).toBe('SAMEORIGIN');
    expect(documentResponse.headers()['x-content-type-options']).toBe('nosniff');
    expect(documentResponse.headers()['cache-control']).toBe(PLAYGROUND_CACHE_CONTROL);
    expect(stylesheetResponse.headers()['content-security-policy']).toBe(
      PLAYGROUND_CONTENT_SECURITY_POLICY,
    );
    expect(stylesheetResponse.headers()['x-frame-options']).toBe('SAMEORIGIN');
    expect(stylesheetResponse.headers()['cache-control']).toBe(PLAYGROUND_CACHE_CONTROL);
  });

  // The host dresses a 404 in the headers of the path it was asked for, and its 404 page is the
  // whole application: a missing playground file must stay sandboxed and must not be kept.
  test('serves a missing playground file with the playground policy and no long lifetime', async ({
    request,
  }) => {
    for (const name of ['missing.css', 'missing.html', 'manifest.json']) {
      const response = await request.get(`${PLAYGROUND_URL_PREFIX}${name}`);

      expect(response.status()).toBe(404);
      expect(response.headers()['content-security-policy']).toBe(
        PLAYGROUND_CONTENT_SECURITY_POLICY,
      );
      expect(response.headers()['x-frame-options']).toBe('SAMEORIGIN');
      expect(response.headers()['cache-control']).toBe(PLAYGROUND_CACHE_CONTROL);
    }
  });

  test('opens the standalone iframe document from the parent link', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/building-a-button.md', 0);

    await page.goto(courseRoute(entry.sourcePath));
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'Open example' }).first().click();
    const popup = await popupPromise;

    await expect(popup).toHaveURL(new RegExp(`${entry.src.replaceAll('/', '\\/')}$`));
    await expect(popup.getByRole('button', { name: 'Button', exact: true })).toBeVisible();
    await popup.close();
  });

  test('uses iframe titles for keyboard navigation', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/building-a-button.md', 0);

    await page.goto(courseRoute(entry.sourcePath));
    const target = page.locator(iframeSelector(entry));
    for (let index = 0; index < 40; index += 1) {
      if (await target.evaluate((iframe) => iframe === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }

    await expect(target).toBeFocused();
  });

  test('does not overflow the mobile viewport horizontally', async ({ page }) => {
    const sourcePaths = [
      manifestEntry('courses/tailwind/building-a-button.md', 0).sourcePath,
      manifestEntry('courses/tailwind/building-a-dashboard.md', 0).sourcePath,
    ];

    await page.setViewportSize({ width: 390, height: 844 });
    for (const sourcePath of sourcePaths) {
      await page.goto(courseRoute(sourcePath));
      const width = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));

      expect(width.scrollWidth, sourcePath).toBeLessThanOrEqual(width.innerWidth);
    }
  });
});

/**
 * Drags the bottom-right corner of an example's frame by `distance` pixels to the right. This
 * sends the mouse events through the Chrome DevTools Protocol: Playwright's own mouse waits for
 * an acknowledgement that never comes once a held button crosses into a sandboxed iframe, so a
 * drag that narrows the frame would stall the test.
 */
const dragFrameCorner = async (page: Page, entry: PlaygroundManifestEntry, distance: number) => {
  const viewport = page.locator(iframeSelector(entry)).locator('xpath=..');
  await viewport.scrollIntoViewIfNeeded();
  const box = await viewport.boundingBox();
  if (!box) throw new Error(`No frame to resize for ${entry.sourcePath}#${entry.ordinal}`);
  // The strip below the iframe holds the corner, so the drag stays clear of the iframe.
  const x = box.x + box.width - 3;
  const y = box.y + box.height - 5;
  const session = await page.context().newCDPSession(page);
  const send = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', left: number) =>
    session.send('Input.dispatchMouseEvent', {
      type,
      x: left,
      y,
      button: 'left',
      buttons: type === 'mouseMoved' && left === x ? 0 : 1,
      clickCount: 1,
    });
  await send('mouseMoved', x);
  await send('mousePressed', x);
  for (let step = 1; step <= 10; step += 1) await send('mouseMoved', x + (distance * step) / 10);
  await send('mouseReleased', x + distance);
  await session.detach();
  return viewport;
};

const gridColumnCount = (frame: ReturnType<typeof playgroundFrame>) =>
  frame
    .locator('.grid')
    .first()
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);

test.describe('resizable Tailwind playground frames', () => {
  test('grow past the column to reach the lg breakpoint and report their width', async ({
    page,
  }) => {
    const entry = manifestEntry('courses/tailwind/breakpoint-utilities.md', 0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(courseRoute(entry.sourcePath));
    await expect(
      page.locator('[data-content-document][data-content-enhanced="true"]'),
    ).toBeVisible();
    const frame = await openPlaygroundFrame(page, entry);
    const figure = page.locator('[data-tailwind-playground]').first();
    const size = figure.locator('.tailwind-playground__size');
    const columnWidth = (await figure.boundingBox())!.width;

    expect(columnWidth).toBeLessThan(1024);
    expect(await gridColumnCount(frame)).toBe(2);
    await expect(size).toHaveText(`${Math.round(columnWidth) - 2}px`);

    const viewport = await dragFrameCorner(page, entry, 300);
    const widened = (await viewport.boundingBox())!;

    // Wide enough for `lg`, whose 1024 pixels the frame reaches inside a one pixel border.
    expect(widened.width).toBeGreaterThanOrEqual(1026);
    await expect.poll(() => gridColumnCount(frame)).toBe(3);
    await expect(size).toHaveText(`${Math.round(widened.width) - 2}px`);
    expect(Math.round((await figure.locator('figcaption').boundingBox())!.width)).toBe(
      Math.round(widened.width),
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });

  // Playwright's mouse never finishes a drag on a page without JavaScript, so this blocks the
  // enhancement script instead: what a reader sees when it does not run.
  test('resize only within the column without the enhancement script', async ({ page }) => {
    await page.route('**/generated/content-enhancements/**', (route) => route.abort());
    const entry = manifestEntry('courses/tailwind/breakpoint-utilities.md', 0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(courseRoute(entry.sourcePath));
    await openPlaygroundFrame(page, entry);
    const figure = page.locator('[data-tailwind-playground]').first();
    const columnWidth = (await figure.boundingBox())!.width;

    const widened = await dragFrameCorner(page, entry, 300);
    expect(Math.round((await widened.boundingBox())!.width)).toBe(Math.round(columnWidth));

    const narrowed = await dragFrameCorner(page, entry, -300);
    expect((await narrowed.boundingBox())!.width).toBeLessThan(columnWidth - 250);
  });

  test('stop at the edge of the window', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/breakpoint-utilities.md', 0);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(courseRoute(entry.sourcePath));
    await expect(
      page.locator('[data-content-document][data-content-enhanced="true"]'),
    ).toBeVisible();
    await openPlaygroundFrame(page, entry);

    const viewport = await dragFrameCorner(page, entry, 1000);
    const widened = (await viewport.boundingBox())!;

    expect(widened.x + widened.width).toBeLessThanOrEqual(1280);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });
});

const playgroundFigure = (page: Page, entry: PlaygroundManifestEntry) =>
  page.locator('figure[data-tailwind-playground]', { has: page.locator(iframeSelector(entry)) });

const prefersDarkInFrame = (frame: ReturnType<typeof playgroundFrame>) =>
  frame.locator('html').evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);

test.describe('dark mode switch for Tailwind playground frames', () => {
  // Playwright pins every frame's color scheme unless told not to, which would hide the one the
  // switch sets on the iframe.
  test.use({ colorScheme: null });

  test('shows a light example in dark mode and back', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/dark-mode.md', 2);
    expect(entry.hasDarkStyles).toBe(true);

    await page.goto(courseRoute(entry.sourcePath));
    await expect(
      page.locator('[data-content-document][data-content-enhanced="true"]'),
    ).toBeVisible();
    const frame = await openPlaygroundFrame(page, entry);
    const toggle = playgroundFigure(page, entry).getByRole('button', { name: 'Dark' });
    const button = frame.getByRole('button', { name: 'Button', exact: true });
    const background = () =>
      button.evaluate((element) => getComputedStyle(element).backgroundColor);
    const lightBackground = await background();

    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(await prefersDarkInFrame(frame)).toBe(false);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => prefersDarkInFrame(frame)).toBe(true);
    await expect.poll(background).not.toBe(lightBackground);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => prefersDarkInFrame(frame)).toBe(false);
    await expect.poll(background).toBe(lightBackground);
  });

  test('follows the reader theme until pressed on an example that follows it', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/dark-mode.md', 0);
    expect(entry.theme).toBe('system');
    expect(entry.hasDarkStyles).toBe(true);

    // Once a test emulates a theme, Playwright pins every frame's preference to it, so this test
    // reads the color scheme the switch sets on the iframe rather than the frame's own preference.
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(courseRoute(entry.sourcePath));
    await expect(
      page.locator('[data-content-document][data-content-enhanced="true"]'),
    ).toBeVisible();
    const iframe = page.locator(iframeSelector(entry));
    const toggle = playgroundFigure(page, entry).getByRole('button', { name: 'Dark' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(iframe).toHaveCSS('color-scheme', 'light');

    // Once pressed, the example stays where the reader put it.
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(iframe).toHaveCSS('color-scheme', 'light');
  });

  test('appears only on examples whose dark styles it can reach', async ({ page }) => {
    const plain = manifestEntry('courses/tailwind/building-a-button.md', 0);
    const ownVariant = manifestEntry('courses/tailwind/user-preference-variants.md', 1);
    expect(plain.hasDarkStyles).toBeUndefined();
    expect(ownVariant.hasDarkStyles).toBeUndefined();

    for (const entry of [plain, ownVariant]) {
      await page.goto(courseRoute(entry.sourcePath));
      await expect(
        page.locator('[data-content-document][data-content-enhanced="true"]'),
      ).toBeVisible();
      await expect(
        playgroundFigure(page, entry).locator('.tailwind-playground__size'),
      ).toBeVisible();
      await expect(playgroundFigure(page, entry).getByRole('button', { name: 'Dark' })).toHaveCount(
        0,
      );
    }
  });
});

test.describe('static Tailwind playground native behavior without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('reserves authored height before and after delayed frame responses', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/building-a-button.md', 0);
    let releaseFrames: (() => void) | undefined;
    const frameGate = new Promise<void>((resolve) => {
      releaseFrames = resolve;
    });

    await page.route('**/generated/playgrounds/*.html', async (route) => {
      await frameGate;
      await route.continue();
    });

    await page.goto(courseRoute(entry.sourcePath), { waitUntil: 'domcontentloaded' });
    await expect(page.locator(iframeSelector(entry))).toBeVisible();
    await waitForStylesheets(page);

    const before = await measurePlayground(page, entry);
    expect(Math.round(before.iframeHeight)).toBe(entry.height);

    releaseFrames?.();
    await expect(
      playgroundFrame(page, entry).getByRole('button', { name: 'Button', exact: true }),
    ).toBeVisible();
    const after = await measurePlayground(page, entry);

    expect(Math.round(after.iframeHeight)).toBe(entry.height);
    expect(after.nextTop).not.toBeNull();
    expect(before.nextTop).not.toBeNull();
    expect(Math.abs((after.nextTop ?? 0) - (before.nextTop ?? 0))).toBeLessThan(1);
  });

  test('isolates duplicate IDs so the fifth checklist label toggles only its own checkbox', async ({
    page,
  }) => {
    const firstEntry = manifestEntry('courses/tailwind/building-an-interactive-checklist.md', 0);
    const fifthEntry = manifestEntry('courses/tailwind/building-an-interactive-checklist.md', 4);

    await page.goto(courseRoute(firstEntry.sourcePath));
    await page.locator(iframeSelector(fifthEntry)).scrollIntoViewIfNeeded();
    await expect(page.locator(iframeSelector(fifthEntry))).toBeVisible();

    const beforeScrollY = await page.evaluate(() => window.scrollY);
    const fifthFrame = await openPlaygroundFrame(page, fifthEntry);
    await fifthFrame.getByLabel('Complete the project documentation').click();
    const afterScrollY = await page.evaluate(() => window.scrollY);

    await expect(fifthFrame.getByLabel('Complete the project documentation')).toBeChecked();
    await expect(
      playgroundFrame(page, firstEntry).getByLabel('Complete the project documentation'),
    ).not.toBeChecked();
    expect(afterScrollY).toBe(beforeScrollY);
  });

  test('keeps native details and form validation behavior inside the sandboxed frame', async ({
    page,
  }) => {
    const dialogEntry = manifestEntry('courses/tailwind/starting-style.md', 1);
    const detailsEntry = manifestEntry('courses/tailwind/starting-style.md', 4);
    const formEntry = manifestEntry('courses/tailwind/group-and-peer-modifiers.md', 4);

    await page.goto(courseRoute(dialogEntry.sourcePath));
    const dialogFrame = await openPlaygroundFrame(page, dialogEntry);
    await expect(dialogFrame.locator('dialog[open]')).toBeVisible();
    await expect(dialogFrame.getByText('Modal content')).toBeVisible();

    await page.goto(courseRoute(detailsEntry.sourcePath));
    const detailsFrame = playgroundFrame(page, detailsEntry);
    await expect(
      detailsFrame.getByText('Native details provides the visible and hidden states.'),
    ).toBeVisible();
    // Enter, not a click: in CI a correctly aimed click right after the scroll to this example has
    // twice had no effect. The checklist test above covers mouse clicks inside an example.
    await detailsFrame.getByText('Toggle the displayed content').press('Enter');
    await expect(
      detailsFrame.getByText('Native details provides the visible and hidden states.'),
    ).toBeHidden();

    await page.goto(courseRoute(formEntry.sourcePath));
    const formValidity = await playgroundFrame(page, formEntry)
      .locator('form input[type="email"][required]')
      .evaluate((input) => ({
        valid: (input as HTMLInputElement).checkValidity(),
        message: (input as HTMLInputElement).validationMessage,
      }));

    expect(formValidity.valid).toBe(false);
    expect(formValidity.message.length).toBeGreaterThan(0);
  });
});

test.describe('static Tailwind playground style isolation', () => {
  test('updates responsive layout inside the frame when viewport width changes', async ({
    page,
  }) => {
    const entry = manifestEntry('courses/tailwind/breakpoint-utilities.md', 0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(courseRoute(entry.sourcePath));
    let frame = await openPlaygroundFrame(page, entry);
    const mobileColumns = await frame
      .locator('.grid')
      .first()
      .evaluate((element) => {
        return getComputedStyle(element).gridTemplateColumns.split(' ').length;
      });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    frame = await openPlaygroundFrame(page, entry);
    const desktopColumns = await frame
      .locator('.grid')
      .first()
      .evaluate((element) => {
        return getComputedStyle(element).gridTemplateColumns.split(' ').length;
      });

    expect(mobileColumns).toBe(1);
    expect(desktopColumns).toBeGreaterThan(mobileColumns);
  });

  test('renders inline custom-property utilities from the linked stylesheet', async ({ page }) => {
    const entry = manifestEntry('courses/tailwind/grid-multi-column-layouts-columns-utility.md', 5);

    await page.goto(courseRoute(entry.sourcePath));
    const frame = await openPlaygroundFrame(page, entry);
    // The text exists as soon as the frame's markup is parsed, which can be
    // before its linked stylesheet has loaded, so retry until the styles apply.
    await expect(async () => {
      const columnMetrics = await frame
        .getByText('Column width controlled by a CSS variable')
        .locator('..')
        .evaluate((element) => {
          const styles = getComputedStyle(element);
          return {
            columnWidth: styles.columnWidth,
            columnGap: styles.columnGap,
          };
        });

      expect(columnMetrics.columnWidth).toMatch(/^(320px|20rem)$/);
      expect(columnMetrics.columnGap).not.toBe('normal');
    }).toPass({ timeout: 5_000 });
  });

  test('keeps default-light examples independent from the site dark preference', async ({
    browserName,
    page,
  }, testInfo) => {
    const entry = manifestEntry('courses/tailwind/dark-mode.md', 2);
    await withSiteDarkPage(page, browserName, testInfo, async (darkPage) => {
      await darkPage.goto(courseRoute(entry.sourcePath));

      const frame = await openPlaygroundFrame(darkPage, entry);
      const result = await frame
        .getByRole('button', { name: 'Button', exact: true })
        .evaluate((element) => {
          const styles = getComputedStyle(element);
          return {
            backgroundColor: styles.backgroundColor,
            color: styles.color,
            prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
          };
        });
      const expectedBackgroundColor = await normalizedColor(darkPage, 'oklch(62.3% 0.214 259.815)');
      const expectedColor = await normalizedColor(darkPage, '#ffffff');

      expect(result.prefersDark).toBe(false);
      expect(result.backgroundColor).toBe(expectedBackgroundColor);
      expect(result.color).toBe(expectedColor);
    });
  });

  test('keeps default-light Canvas and CanvasText colors under the site dark preference', async ({
    browserName,
    page,
  }, testInfo) => {
    const entry = manifestEntry('courses/tailwind/building-an-interactive-checklist.md', 4);
    await withSiteDarkPage(page, browserName, testInfo, async (darkPage) => {
      await darkPage.goto(courseRoute(entry.sourcePath));

      const frame = await openPlaygroundFrame(darkPage, entry);
      await expect(frame.locator('body')).toBeVisible();
      const colors = await frame.locator('body').evaluate((body) => {
        const sample = document.createElement('div');
        sample.style.colorScheme = 'light';
        sample.style.backgroundColor = 'Canvas';
        sample.style.color = 'CanvasText';
        document.body.append(sample);
        const sampleStyles = getComputedStyle(sample);
        const expectedCanvas = sampleStyles.backgroundColor;
        const expectedCanvasText = sampleStyles.color;
        sample.remove();

        const htmlStyles = getComputedStyle(document.documentElement);
        const bodyStyles = getComputedStyle(body);
        return {
          bodyColor: bodyStyles.color,
          htmlBackgroundColor: htmlStyles.backgroundColor,
          htmlColor: htmlStyles.color,
          htmlColorScheme: htmlStyles.colorScheme,
          prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
          expectedCanvas,
          expectedCanvasText,
        };
      });

      expect(colors.prefersDark).toBe(false);
      expect(colors.htmlColorScheme).toBe('light');
      expect(colors.htmlBackgroundColor).toBe(colors.expectedCanvas);
      expect(colors.htmlColor).toBe(colors.expectedCanvasText);
      expect(colors.bodyColor).toBe(colors.expectedCanvasText);
    });
  });

  test('lets standalone system-theme documents honor the browser color preference', async ({
    page,
  }) => {
    const entry = manifestEntry('courses/tailwind/tailwind-color-schemes.md', 1);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(entry.src);

    const colors = await page.locator('body').evaluate((body) => {
      const sample = document.createElement('div');
      sample.style.colorScheme = 'dark';
      sample.style.backgroundColor = 'Canvas';
      sample.style.color = 'CanvasText';
      document.body.append(sample);
      const sampleStyles = getComputedStyle(sample);
      const expectedCanvas = sampleStyles.backgroundColor;
      const expectedCanvasText = sampleStyles.color;
      sample.remove();

      const htmlStyles = getComputedStyle(document.documentElement);
      const bodyStyles = getComputedStyle(body);
      return {
        bodyColor: bodyStyles.color,
        htmlBackgroundColor: htmlStyles.backgroundColor,
        htmlColor: htmlStyles.color,
        htmlColorScheme: htmlStyles.colorScheme,
        prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
        expectedCanvas,
        expectedCanvasText,
      };
    });

    expect(colors.prefersDark).toBe(true);
    expect(colors.htmlColorScheme).toBe('dark');
    expect(colors.htmlBackgroundColor).toBe(colors.expectedCanvas);
    expect(colors.htmlColor).toBe(colors.expectedCanvasText);
    expect(colors.bodyColor).toBe(colors.expectedCanvasText);
  });

  test('keeps linked manual dark-theme examples independent from the site light preference', async ({
    page,
  }) => {
    const entry = manifestEntry('courses/tailwind/colors-and-css-variables.md', 4);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(courseRoute(entry.sourcePath));

    const frame = await openPlaygroundFrame(page, entry);
    const colors = await frame.getByText('Automatically themed').evaluate((element) => {
      const styles = getComputedStyle(element);
      return { backgroundColor: styles.backgroundColor, color: styles.color };
    });
    const expectedBackgroundColor = await normalizedColor(page, '#1a1a1a');
    const expectedColor = await normalizedColor(page, '#ffffff');

    expect(colors.backgroundColor).toBe(expectedBackgroundColor);
    expect(colors.color).toBe(expectedColor);
  });

  test('honors explicit system media preference in the iframe independently of parent markup', async ({
    page,
  }) => {
    const entry = manifestEntry('courses/tailwind/tailwind-color-schemes.md', 1);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(courseRoute(entry.sourcePath));
    const lightFrame = await openPlaygroundFrame(page, entry);
    const lightBackgroundColor = await lightFrame
      .getByText('Adapts to system preference')
      .evaluate((element) => getComputedStyle(element).backgroundColor);

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();

    const darkFrame = await openPlaygroundFrame(page, entry);
    const darkBackgroundColor = await darkFrame
      .getByText('Adapts to system preference')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    const expectedDarkBackgroundColor = await normalizedColor(page, 'oklch(21% 0.034 264.665)');

    expect(lightBackgroundColor).not.toBe(darkBackgroundColor);
    expect(darkBackgroundColor).toBe(expectedDarkBackgroundColor);
  });
});
