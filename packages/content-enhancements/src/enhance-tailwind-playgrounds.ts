/** Space kept between a widened example and the window's edge, at most. */
const WINDOW_GUTTER = 32;

type Playground = {
  figure: HTMLElement;
  viewport: HTMLElement;
  frame: HTMLIFrameElement;
  size: HTMLElement;
  /** The frame's authored `color-scheme`, put back on destroy. */
  colorScheme: string;
  toggle?: HTMLButtonElement;
};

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
const createColorSchemeToggle = (frame: HTMLIFrameElement): HTMLButtonElement => {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'tailwind-playground__scheme';
  toggle.textContent = 'Dark';
  toggle.title = 'Show this example in dark mode';
  toggle.setAttribute('aria-pressed', String(rendersDark(frame.style.colorScheme)));
  toggle.addEventListener('click', () => {
    const dark = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed', String(dark));
    frame.style.colorScheme = dark ? 'dark' : 'light';
  });
  return toggle;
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

    const size = document.createElement('span');
    size.className = 'tailwind-playground__size';
    size.title = 'The width of this example. Drag the corner of the frame to resize it.';
    links.prepend(size);
    const colorScheme = frame.style.colorScheme;
    const toggle = figure.hasAttribute('data-tailwind-playground-dark-styles')
      ? createColorSchemeToggle(frame)
      : undefined;
    if (toggle) size.after(toggle);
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
        toggle?.remove();
        frame.style.colorScheme = colorScheme;
        viewport.style.removeProperty('--tailwind-playground-max-width');
        figure.style.removeProperty('--tailwind-playground-frame-width');
        figure.removeAttribute('data-tailwind-playground-widened');
      }
    },
  };
}
