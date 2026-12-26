import { expect, test } from '@playwright/test';

for (const viewport of [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 375, height: 812 },
]) {
  test(`the home page ends with the footer on a ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');

    const footer = page.getByRole('contentinfo');
    await expect(footer).toHaveCount(1);

    // Reading order is not enough: a grid or an `order` can still draw the footer above content.
    const footerTop = await footer.evaluate((element) => element.getBoundingClientRect().top);
    const contentBottom = await page
      .getByRole('main')
      .evaluate((main) =>
        Math.max(
          ...Array.from(
            main.querySelectorAll('section, li, p'),
            (element) => element.getBoundingClientRect().bottom,
          ),
        ),
      );
    expect(footerTop).toBeGreaterThanOrEqual(contentBottom);
  });
}

test('a phone puts a heading over the part of the biography that follows the lists', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');

  const top = (name: string): Promise<number> =>
    page
      .getByRole('heading', { level: 2, name })
      .evaluate((element) => element.getBoundingClientRect().top);
  const resumed = await page
    .getByText('Before Redpoint, I joined')
    .evaluate((element) => element.getBoundingClientRect().top);

  const heading = await top('More about me');
  expect(heading).toBeGreaterThan(await top('Experiments'));
  expect(resumed).toBeGreaterThan(heading);

  // Beside the lists the biography is in one piece, so the heading would only interrupt it.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole('heading', { name: 'More about me' })).toBeHidden();
});
