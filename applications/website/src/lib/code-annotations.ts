const ANNOTATION_PATTERNS: readonly RegExp[] = [
  /^\s*\/\/\s*\[!note\s+(.*?)\]\s*$/,
  /^\s*#\s*\[!note\s+(.*?)\]\s*$/,
  /^\s*\/\*\s*\[!note\s+(.*?)\]\s*\*\/\s*$/,
  /^\s*<!--\s*\[!note\s+(.*?)\]\s*-->\s*$/,
];

const INLINE_CODE_PATTERN = /(`[^`\n]+`)/g;

export type ExtractedAnnotations = {
  cleanedCode: string;
  annotations: Map<number, string[]>;
};

/**
 * Strip annotation comment lines from code. Returns cleaned code and a map
 * of line indices (0-based, in the cleaned output) to annotation text.
 * Each annotation attaches to the code line immediately above it, and consecutive annotations
 * all attach to that same line. An annotation before any code line has nothing to attach to, so
 * it is dropped with a warning rather than silently.
 */
export function extractAnnotations(code: string): ExtractedAnnotations {
  const lines = code.split('\n');
  const cleanedLines: string[] = [];
  const annotations = new Map<number, string[]>();

  for (const line of lines) {
    let annotationText: string | null = null;

    for (const pattern of ANNOTATION_PATTERNS) {
      const match = line.match(pattern);
      if (match) {
        annotationText = match[1];
        break;
      }
    }

    if (annotationText !== null) {
      const previousIndex = cleanedLines.length - 1;
      if (previousIndex >= 0) {
        annotations.set(previousIndex, [...(annotations.get(previousIndex) ?? []), annotationText]);
      } else {
        console.warn(
          `[code-annotations] Dropped "[!note ${annotationText}]": it comes before the first line of code, so there is no line above it to annotate.`,
        );
      }
      continue;
    }

    cleanedLines.push(line);
  }

  return { cleanedCode: cleanedLines.join('\n'), annotations };
}

/**
 * Escape characters that Svelte would interpret as template syntax.
 * Used for annotation text injected after escapeSvelte has already run.
 */
function escapeAnnotationText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .replace(/`/g, '&#96;');
}

/**
 * Render annotation text as safe HTML, preserving backtick-delimited inline code.
 */
export function renderAnnotationHtml(text: string): string {
  return text
    .split(INLINE_CODE_PATTERN)
    .map((segment) => {
      if (segment.startsWith('`') && segment.endsWith('`')) {
        return `<code>${escapeAnnotationText(segment.slice(1, -1))}</code>`;
      }

      return escapeAnnotationText(segment);
    })
    .join('');
}

const renderAnnotations = (annotations: string[]): string =>
  annotations
    .map(
      (annotation) =>
        `<span class="code-annotation"><span class="code-annotation-indicator">Note</span> ${renderAnnotationHtml(annotation)}</span>`,
    )
    .join('');

const shikiLineStart = /<span class="line(?: [^"]*)?">/;

/**
 * Inject annotation HTML elements after the specified lines in Shiki output.
 * Splits on `<span class="line">` boundaries (including lines that carry extra classes, such as
 * `highlighted`) and inserts annotation spans.
 */
export function injectAnnotations(html: string, annotations: Map<number, string[]>): string {
  if (annotations.size === 0) return html;

  const parts = html.split(new RegExp(`(?=${shikiLineStart.source})`));
  const result: string[] = [];
  let lineIndex = 0;

  for (const part of parts) {
    if (new RegExp(`^${shikiLineStart.source}`).test(part)) {
      if (lineIndex > 0) {
        const annotation = annotations.get(lineIndex - 1);
        if (annotation !== undefined) {
          result.push(renderAnnotations(annotation));
        }
      }
      lineIndex++;
    }

    result.push(part);
  }

  const lastAnnotation = annotations.get(lineIndex - 1);
  if (lastAnnotation !== undefined) {
    const lastIndex = result.length - 1;
    result[lastIndex] = result[lastIndex].replace(
      '</code></pre>',
      `${renderAnnotations(lastAnnotation)}</code></pre>`,
    );
  }

  return result.join('');
}

/**
 * Inject annotation HTML elements into already-escaped plain text, where lines are separated by
 * newlines rather than wrapped in spans. An annotation follows the line it annotates.
 */
export function injectPlainTextAnnotations(
  escapedCode: string,
  annotations: Map<number, string[]>,
): string {
  if (annotations.size === 0) return escapedCode;
  const lines = escapedCode.split('\n');
  return lines
    .map((line, index) => {
      const annotation = annotations.get(index);
      const newline = index < lines.length - 1 ? '\n' : '';
      return `${line}${newline}${annotation === undefined ? '' : renderAnnotations(annotation)}`;
    })
    .join('');
}
