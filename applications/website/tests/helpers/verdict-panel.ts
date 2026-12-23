import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * The answer panel once drew its tone, headline and next steps at three left edges, and ran wider
 * than the text above it. Every visible line in it shares one left edge, and its right edge stops
 * at or before the right edge of the page's introduction.
 */
export const expectAlignedVerdictPanel = async (page: Page, label: string): Promise<void> => {
  const panel = page.getByRole('region', { name: label, exact: true });
  await expect(panel).toBeVisible();

  const lefts = await panel.evaluate((element) =>
    [...element.querySelectorAll('p, li')]
      .filter((line) => !line.classList.contains('sr-only') && line.getClientRects().length > 0)
      .map((line) => Math.round(line.getBoundingClientRect().left)),
  );
  expect(lefts.length, 'the panel shows a headline and at least one more line').toBeGreaterThan(1);
  expect([...new Set(lefts)], `left edges of the panel's lines: ${lefts.join(', ')}`).toHaveLength(
    1,
  );

  const edges = await page.evaluate((name) => {
    const right = (element: Element | null): number =>
      element ? Math.round(element.getBoundingClientRect().right) : Number.NaN;

    return {
      panel: right(document.querySelector(`section[aria-label="${name}"]`)),
      introduction: right(document.querySelector('main .introduction')),
    };
  }, label);
  expect(edges.panel).toBeLessThanOrEqual(edges.introduction);
};
