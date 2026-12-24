import { Band } from './screensaver/band';

/**
 * Brings the band across the top of the page to life. Every page loads this file on its own, apart
 * from the content enhancements, because every page has a band and some have no content document.
 *
 * A page that navigates in the browser swaps its band without loading a new document, so
 * `masthead.svelte` sends `bandchange` whenever its title is new.
 */

type Running = { element: HTMLElement; band: Band };

let running: Running | null = null;

const stop = (): void => {
  running?.band.destroy();
  running = null;
};

const start = (): void => {
  const element = document.querySelector<HTMLElement>('[data-band]');
  if (running && running.element === element) {
    running.band.refresh();
    return;
  }
  stop();
  const screen = element?.querySelector<HTMLElement>('[data-band-screen]');
  if (!element || !screen) return;
  const band = Band.start(element, screen);
  if (band) running = { element, band };
};

start();
document.addEventListener('bandchange', start);
window.addEventListener('pagehide', stop);
// The back/forward cache restores the document as `pagehide` left it.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) start();
});
