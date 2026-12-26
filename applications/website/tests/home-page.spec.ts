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
