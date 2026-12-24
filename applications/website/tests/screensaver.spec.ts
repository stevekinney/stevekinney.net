import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    bandDraws: number;
  }
}

/** How many times the band draws itself over a stretch of the page's own time. */
const drawsDuring = async (page: Page, milliseconds: number): Promise<number> => {
  const before = await page.evaluate(() => window.bandDraws);
  await page.clock.runFor(milliseconds);
  return (await page.evaluate(() => window.bandDraws)) - before;
};

test('the flying crowd follows a change to the reduced motion setting', async ({ page }) => {
  // The test browser has no graphics card, and the band holds still without one or when frames come
  // slowly. So report one, count the draws instead of making them, and let only the test move time.
  await page.addInitScript(() => {
    window.bandDraws = 0;
    const { getParameter } = WebGLRenderingContext.prototype;
    WebGLRenderingContext.prototype.getParameter = function (name) {
      const value: unknown = getParameter.call(this, name);
      return typeof value === 'string' ? 'A graphics card' : value;
    };
    WebGLRenderingContext.prototype.drawArrays = () => {
      window.bandDraws += 1;
    };
  });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/privacy');
  await expect(page.locator('[data-band][data-live]')).toBeAttached();
  expect(await drawsDuring(page, 1000)).toBeGreaterThan(5);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(3000);
  expect(await drawsDuring(page, 1000)).toBe(0);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.runFor(1000);
  expect(await drawsDuring(page, 1000)).toBeGreaterThan(5);
});
