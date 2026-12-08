/**
 * The layout rules for a built figure, as one function that runs inside the page showing the SVG.
 *
 * Playwright sends `analyzeFigure` to the browser as source text, so the function can use nothing
 * from this module or any other, and everything it needs arrives as its argument. It also has to
 * reach the browser as written: see the note on loaders in `check-figures.ts`.
 */

/** Every color a figure may use: the builder's palette, its pattern and shadow colors, and black. */
export const PALETTE = [
  '#DC3A1E',
  '#F48743',
  '#FBD2AD',
  '#285962',
  '#0C2D40',
  '#05264F',
  '#186B8C',
  '#2B8D99',
  '#4F054B',
  '#333333',
  '#666666',
  '#FFFFFF',
  '#FDFBF9',
  '#FCF7ED',
  '#F0E9D9',
  '#C2C8BD',
  '#D9D0BE',
  '#131313',
  '#FF9D6E',
  '#FFC897',
  '#FBE7E4',
  '#FEF1E8',
  '#FDE9D6',
  '#E3F0F2',
  '#E1E5EA',
  '#E3EDF1',
  '#EAE1E9',
  '#E7EDF0',
  '#FBE9E5',
  '#58170C',
  '#000000',
];

/**
 * `primary` measures the figure as drawn. `fallback` measures it again in Arial, Courier New and
 * Times New Roman, the fonts a reader without Helvetica Neue gets. `stress` widens every letter a
 * little to find text that only just fits.
 */
export type AnalysisMode = 'primary' | 'fallback' | 'stress';

export type Analysis = {
  width: number;
  height: number;
  errors: string[];
  warnings: string[];
  textElements: number;
  words: number;
  smallestFontSize: number | null;
};

/** Measures the figure the page is showing and lists what is wrong with it. */
export const analyzeFigure = ({
  palette,
  mode,
}: {
  palette: string[];
  mode: AnalysisMode;
}): Analysis => {
  type Edges = { left: number; top: number; right: number; bottom: number };
  type Box = Edges & { width: number; height: number };

  const svg = document.documentElement as unknown as SVGSVGElement;
  const canvasWidth = svg.viewBox.baseVal.width;
  const canvasHeight = svg.viewBox.baseVal.height;
  const hasStripe = [...document.querySelectorAll('rect')].some(
    (rectangle) =>
      rectangle.getAttribute('y') === String(canvasHeight - 20) &&
      rectangle.getAttribute('height') === '4',
  );
  const boxOf = (element: Element): Box => {
    const bounds = element.getBoundingClientRect();
    return {
      left: bounds.left,
      top: bounds.top,
      right: bounds.right,
      bottom: bounds.bottom,
      width: bounds.width,
      height: bounds.height,
    };
  };
  const quoteOf = (element: Element): string => {
    const lines = [...element.children].filter(
      (child) => child.tagName === 'tspan' && child.hasAttribute('dy'),
    );
    const text = lines.length
      ? lines.map((line) => line.textContent).join(' ')
      : (element.textContent ?? '');
    return text.trim().replace(/\s+/g, ' ').slice(0, 48);
  };
  const texts = [...document.querySelectorAll('text')]
    .filter((element) => !element.closest('defs') && (element.textContent ?? '').trim())
    .map((element) => {
      const box = boxOf(element);
      const fontSize = parseFloat(getComputedStyle(element).fontSize);
      return {
        element,
        box,
        fontSize,
        quote: quoteOf(element),
        // The line box is taller than the letters: trim the space above the capitals and below
        // the baseline so only the ink counts.
        ink: {
          left: box.left,
          right: box.right,
          top: box.top + fontSize * 0.2,
          bottom: box.bottom - fontSize * 0.08,
        },
      };
    });
  const boxes = [...document.querySelectorAll('[data-box]')].map((element) => ({
    element,
    kind: element.getAttribute('data-box') ?? '',
    box: boxOf(element),
  }));
  const errors: string[] = [];
  const warnings: string[] = [];
  const round = (value: number): number => Math.round(value * 10) / 10;
  const paddingByKind: Record<string, number> = { card: 8, pill: 7, chip: 4, group: 8, badge: -1 };
  const overlapOf = (first: Edges, second: Edges): { x: number; y: number } => ({
    x: Math.min(first.right, second.right) - Math.max(first.left, second.left),
    y: Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top),
  });
  const holds = (box: Edges, x: number, y: number): boolean =>
    x > box.left && x < box.right && y > box.top && y < box.bottom;

  for (const text of texts) {
    if (text.fontSize < 12) {
      errors.push(`font size ${text.fontSize}px is below the 12px minimum: "${text.quote}"`);
    }
    if (
      text.ink.left < 20 ||
      text.ink.right > canvasWidth - 20 ||
      text.ink.top < 10 ||
      text.ink.bottom > canvasHeight - (hasStripe ? 26 : 10)
    ) {
      errors.push(
        `text leaves the canvas safe area (x ${round(text.ink.left)}..${round(text.ink.right)}, y ${round(text.ink.top)}..${round(text.ink.bottom)}): "${text.quote}"`,
      );
    }
    const centerX = (text.box.left + text.box.right) / 2;
    const centerY = (text.ink.top + text.ink.bottom) / 2;
    for (const { kind, box } of boxes) {
      const padding = paddingByKind[kind] ?? 6;
      if (holds(box, centerX, centerY)) {
        const overflow = {
          left: box.left + padding - text.ink.left,
          right: text.ink.right - (box.right - padding),
          top: box.top + Math.min(padding, 4) - text.ink.top,
          bottom: text.ink.bottom - (box.bottom - Math.min(padding, 5)),
        };
        for (const [side, amount] of Object.entries(overflow)) {
          if (amount > 0.75) {
            errors.push(
              `text overflows its ${kind} on the ${side} by ${round(amount)}px (needs ${padding}px padding): "${text.quote}"`,
            );
          }
        }
      } else {
        const overlap = overlapOf(text.ink, box);
        if (overlap.x > 1.5 && overlap.y > 1.5 && !text.element.hasAttribute('data-overlap-ok')) {
          errors.push(`text overlaps the edge of a ${kind} it is not inside: "${text.quote}"`);
        }
      }
    }
  }

  const luminanceOf = (value: string): number | null => {
    const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/) ?? value.match(/#(..)(..)(..)/);
    if (!match) return null;
    const channel = (raw: string): number => {
      const level = (value.startsWith('#') ? parseInt(raw, 16) : Number(raw)) / 255;
      return level <= 0.03928 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(match[1]) + 0.7152 * channel(match[2]) + 0.0722 * channel(match[3]);
  };
  if (mode === 'primary') {
    for (const text of texts) {
      const centerX = (text.box.left + text.box.right) / 2;
      const centerY = (text.ink.top + text.ink.bottom) / 2;
      // The surface behind a text is the smallest box that holds its center.
      let surface = svg.getAttribute('data-surface') ?? '#FFFFFF';
      let smallestArea = Infinity;
      for (const { element, box } of boxes) {
        const value = element.getAttribute('data-surface');
        if (!value || value === 'none') continue;
        if (holds(box, centerX, centerY) && box.width * box.height < smallestArea) {
          surface = value;
          smallestArea = box.width * box.height;
        }
      }
      const reported = new Set<string>();
      for (const run of [text.element, ...text.element.querySelectorAll('tspan')]) {
        const style = getComputedStyle(run);
        const foreground = luminanceOf(style.fill);
        const background = luminanceOf(surface);
        if (foreground === null || background === null) continue;
        const ratio =
          (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        const isLarge = Number(style.fontWeight) >= 600 || parseFloat(style.fontSize) >= 18;
        const needed = isLarge ? 3 : 4.5;
        const key = `${style.fill}|${needed}`;
        if (ratio < needed - 0.05 && !reported.has(key)) {
          reported.add(key);
          errors.push(
            `low contrast ${round(ratio)}:1 (needs ${needed}:1) for ${style.fill} text on ${surface}: "${text.quote}"`,
          );
        }
      }
    }
  }
  for (let first = 0; first < texts.length; first += 1) {
    for (let second = first + 1; second < texts.length; second += 1) {
      const overlap = overlapOf(texts[first].ink, texts[second].ink);
      if (overlap.x > 1.5 && overlap.y > 1.5) {
        errors.push(`two texts overlap: "${texts[first].quote}" and "${texts[second].quote}"`);
      }
    }
  }
  if (mode === 'primary') {
    for (const { kind, box } of boxes) {
      if (
        box.left < 12 ||
        box.right > canvasWidth - 12 ||
        box.top < 8 ||
        box.bottom > canvasHeight - (hasStripe ? 24 : 8)
      ) {
        errors.push(
          `a ${kind} leaves the canvas (x ${round(box.left)}..${round(box.right)}, y ${round(box.top)}..${round(box.bottom)})`,
        );
      }
    }
    const solid = boxes.filter(({ kind }) => ['card', 'pill', 'chip'].includes(kind));
    const contains = (outer: Edges, inner: Edges): boolean =>
      inner.left >= outer.left - 0.5 &&
      inner.right <= outer.right + 0.5 &&
      inner.top >= outer.top - 0.5 &&
      inner.bottom <= outer.bottom + 0.5;
    for (let first = 0; first < solid.length; first += 1) {
      for (let second = first + 1; second < solid.length; second += 1) {
        const one = solid[first];
        const other = solid[second];
        const overlap = overlapOf(one.box, other.box);
        if (
          overlap.x > 2 &&
          overlap.y > 2 &&
          !contains(one.box, other.box) &&
          !contains(other.box, one.box)
        ) {
          warnings.push(
            `two boxes partly overlap (${one.kind} at x ${round(one.box.left)}, y ${round(one.box.top)} and ${other.kind} at x ${round(other.box.left)}, y ${round(other.box.top)})`,
          );
        }
      }
    }
    for (const edge of document.querySelectorAll<SVGGeometryElement>('[data-edge]')) {
      const length = edge.getTotalLength();
      const matrix = edge.getScreenCTM();
      if (!matrix) continue;
      const crossedTexts = new Set<string>();
      const stepsInsideBox = new Map<(typeof solid)[number], number>();
      // Walk the arrow three pixels at a time and note what each point lands on.
      for (let distance = 0; distance <= length; distance += 3) {
        const point = edge.getPointAtLength(distance);
        const x = point.x * matrix.a + point.y * matrix.c + matrix.e;
        const y = point.x * matrix.b + point.y * matrix.d + matrix.f;
        if (x < 4 || x > canvasWidth - 4 || y < 4 || y > canvasHeight - 4) {
          errors.push('an arrow leaves the canvas');
        }
        for (const text of texts) {
          if (text.element.hasAttribute('data-edge-label')) continue;
          if (
            x > text.ink.left - 1 &&
            x < text.ink.right + 1 &&
            y > text.ink.top - 1 &&
            y < text.ink.bottom + 1
          ) {
            crossedTexts.add(text.quote);
          }
        }
        for (const candidate of solid) {
          const { box } = candidate;
          if (x > box.left + 4 && x < box.right - 4 && y > box.top + 4 && y < box.bottom - 4) {
            stepsInsideBox.set(candidate, (stepsInsideBox.get(candidate) ?? 0) + 1);
          }
        }
      }
      for (const quote of crossedTexts) errors.push(`an arrow passes through text: "${quote}"`);
      for (const [{ kind, box }, steps] of stepsInsideBox) {
        if (steps > 5) {
          warnings.push(
            `an arrow runs ${steps * 3}px inside a ${kind} at x ${round(box.left)}, y ${round(box.top)}`,
          );
        }
      }
    }
    const hexOf = (value: string): string | null => {
      const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!match) return null;
      return `#${[1, 2, 3].map((index) => Number(match[index]).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    };
    const unpainted = [
      'defs',
      'style',
      'title',
      'desc',
      'marker',
      'pattern',
      'filter',
      'feDropShadow',
      'g',
      'svg',
    ];
    const unknownColors = new Set<string>();
    for (const element of document.querySelectorAll('svg *')) {
      if (unpainted.includes(element.tagName)) continue;
      const style = getComputedStyle(element);
      for (const property of ['fill', 'stroke'] as const) {
        const hex = hexOf(style[property]);
        if (hex && !palette.includes(hex)) {
          unknownColors.add(`${hex} (${property} of <${element.tagName}>)`);
        }
      }
    }
    for (const entry of [...unknownColors].slice(0, 8)) {
      errors.push(`color outside the palette: ${entry}`);
    }
    if (!document.querySelector('title') || !document.querySelector('desc')) {
      errors.push('missing <title> or <desc>');
    }
    for (const tag of ['script', 'foreignObject', 'image', 'a', 'use']) {
      if (document.querySelector(tag)) errors.push(`<${tag}> is not allowed`);
    }
  }
  return {
    width: canvasWidth,
    height: canvasHeight,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    textElements: texts.length,
    words: texts.reduce(
      (sum, text) => sum + (text.element.textContent ?? '').trim().split(/\s+/).length,
      0,
    ),
    smallestFontSize: texts.length ? Math.min(...texts.map((text) => text.fontSize)) : null,
  };
};
