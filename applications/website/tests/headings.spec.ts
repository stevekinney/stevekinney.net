import { expect, test } from '@playwright/test';

test('the 404 page has exactly one h1, naming the error', async ({ page }) => {
  // `404.html` is a shell the browser renders, so only a browser can count what it shows.
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);

  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('404');
});

for (const path of ['/', '/writing', '/writing/page/2', '/courses']) {
  test(`${path} has exactly one h1, and the logo is not a heading`, async ({ page }) => {
    await page.goto(path);

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('header h1, header h2, header h3')).toHaveCount(0);
  });
}
