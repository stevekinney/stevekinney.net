import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Opens a page and waits until it's interactive. Experiment pages are
 * prerendered, and `page.goto` resolves before their scripts even load, so a
 * click, keystroke, or chosen file before then lands where nothing listens.
 * The root layout sets `data-hydrated` on `<html>` once the page has mounted.
 *
 * File drop zones start open. A spec that needs one closed passes
 * `fileControlsOpen: false`, which stores the reader's choice to close it.
 */
export const openExperiment = async (
  page: Page,
  path: string,
  { fileControlsOpen = true }: { fileControlsOpen?: boolean } = {},
): Promise<void> => {
  if (!fileControlsOpen) {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('experiments:file-drop-zone-collapsed', 'true');
      } catch {
        // The zone stays open, and the spec that needs it closed will say so.
      }
    });
  }

  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
};
