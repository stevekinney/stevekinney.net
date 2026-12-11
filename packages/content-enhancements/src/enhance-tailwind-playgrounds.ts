/** Space kept between a widened example and the window's edge, at most. */
const WINDOW_GUTTER = 32;

type Playground = {
  figure: HTMLElement;
  viewport: HTMLElement;
  frame: HTMLIFrameElement;
  size: HTMLElement;
  /** The frame's authored `color-scheme`, put back on destroy. */
  colorScheme: string;
  toggle?: ColorSchemeToggle;
};

type ColorSchemeToggle = { button: HTMLButtonElement; destroy: () => void };

/** True when the frame would render dark as authored: pinned dark, or following a dark reader. */
const rendersDark = (colorScheme: string): boolean => {
  const schemes = colorScheme.split(/\s+/);
  if (!schemes.includes('dark')) return false;
  return !schemes.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * The document inside a frame takes `prefers-color-scheme` from the frame's `color-scheme`, so
 * switching that property shows an example's `dark:` styles without reloading it. Only examples
 * marked as having dark styles get the switch; on the others it would only darken the page behind
 * text that was never styled for it.
 */
const createColorSchemeToggle = (frame: HTMLIFrameElement): ColorSchemeToggle => {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'tailwind-playground__control';
  toggle.setAttribute('aria-label', 'Dark mode');
  toggle.title = 'Show this example in dark mode';
  // A constant crescent moon; nothing from the page reaches this markup.
  toggle.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  // An example that follows the reader's theme changes with it until the switch pins it, so the
  // switch follows too; otherwise the next press would set the scheme the frame already shows.
  const authored = frame.style.colorScheme;
  const readerTheme = matchMedia('(prefers-color-scheme: dark)');
  let pinned = false;
  const sync = (): void => {
    if (!pinned) toggle.setAttribute('aria-pressed', String(rendersDark(authored)));
  };
  sync();
  readerTheme.addEventListener('change', sync);
  toggle.addEventListener('click', () => {
    const dark = toggle.getAttribute('aria-pressed') !== 'true';
    pinned = true;
    toggle.setAttribute('aria-pressed', String(dark));
    frame.style.colorScheme = dark ? 'dark' : 'light';
  });
  return {
    button: toggle,
    destroy: () => {
      readerTheme.removeEventListener('change', sync);
      toggle.remove();
    },
  };
};

/**
 * Playground frames resize with CSS alone, but only inside the text column: CSS cannot tell how
 * far the column is from the window's edge. This lets each frame grow to that edge, which is what
 * the wider breakpoints need, keeps the caption as wide as the frame, and shows the frame's width.
 * Examples with dark styles also get a switch between light and dark.
 */
export function enhanceTailwindPlaygrounds(root: HTMLElement): { destroy: () => void } {
  const playgrounds: Playground[] = [];
  for (const figure of root.querySelectorAll<HTMLElement>('[data-tailwind-playground]')) {
    const viewport = figure.querySelector<HTMLElement>('.tailwind-playground__viewport');
    const frame = viewport?.querySelector('iframe');
    const links = figure.querySelector('.tailwind-playground__links');
    if (!viewport || !frame || !links) continue;

    // The width sits in the strip below the frame, beside the corner a reader drags to change it.
    const size = document.createElement('span');
    size.className = 'tailwind-playground__size';
    size.setAttribute('aria-hidden', 'true');
    viewport.append(size);
    const colorScheme = frame.style.colorScheme;
    const toggle = figure.hasAttribute('data-tailwind-playground-dark-styles')
      ? createColorSchemeToggle(frame)
      : undefined;
    if (toggle) links.lastElementChild?.before(toggle.button);
    playgrounds.push({ figure, viewport, frame, size, colorScheme, toggle });
  }

  const byViewport = new Map(playgrounds.map((playground) => [playground.viewport, playground]));

  const setLimits = (): void => {
    const windowWidth = document.documentElement.clientWidth;
    for (const { figure, viewport } of playgrounds) {
      const { left } = figure.getBoundingClientRect();
      const limit = Math.max(
        figure.clientWidth,
        Math.floor(windowWidth - left - Math.min(left, WINDOW_GUTTER)),
      );
      viewport.style.setProperty('--tailwind-playground-max-width', `${limit}px`);
    }
  };

  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const playground = byViewport.get(entry.target as HTMLElement);
      if (!playground) continue;
      playground.size.textContent = `${playground.frame.clientWidth}px`;
      const width = playground.viewport.offsetWidth;
      playground.figure.style.setProperty('--tailwind-playground-frame-width', `${width}px`);
      playground.figure.toggleAttribute(
        'data-tailwind-playground-widened',
        width > playground.figure.clientWidth + 1,
      );
    }
  });

  let frameRequest = 0;
  const onWindowResize = (): void => {
    cancelAnimationFrame(frameRequest);
    frameRequest = requestAnimationFrame(setLimits);
  };

  setLimits();
  for (const { viewport } of playgrounds) observer.observe(viewport);
  window.addEventListener('resize', onWindowResize);

  return {
    destroy: () => {
      window.removeEventListener('resize', onWindowResize);
      cancelAnimationFrame(frameRequest);
      observer.disconnect();
      for (const { figure, viewport, frame, size, colorScheme, toggle } of playgrounds) {
        size.remove();
        toggle?.destroy();
        frame.style.colorScheme = colorScheme;
        viewport.style.removeProperty('--tailwind-playground-max-width');
        figure.style.removeProperty('--tailwind-playground-frame-width');
        figure.removeAttribute('data-tailwind-playground-widened');
      }
    },
  };
}
