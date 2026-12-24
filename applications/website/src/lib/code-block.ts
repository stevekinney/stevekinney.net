import { transformerMetaHighlight } from '@shikijs/transformers';
import { parseTailwindPlaygroundMetadata } from '@stevekinney/utilities/tailwind-playground-metadata';
import { escapeSvelte } from 'mdsvex';
import type { ShikiTransformer } from 'shiki';
import { bundledLanguages, codeToHtml } from 'shiki';

// This module is imported by `svelte.config.ts`, which Node loads with its native TypeScript
// loader: keep relative imports explicit (`.ts`) and never use a path alias.

const ANNOTATION_PATTERNS: readonly RegExp[] = [
  /^\s*\/\/\s*\[!note\s+(.*?)\]\s*$/,
  /^\s*#\s*\[!note\s+(.*?)\]\s*$/,
  /^\s*\/\*\s*\[!note\s+(.*?)\]\s*\*\/\s*$/,
  /^\s*<!--\s*\[!note\s+(.*?)\]\s*-->\s*$/,
];

const ANNOTATION_MARKER = '[!note';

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
  if (!code.includes(ANNOTATION_MARKER)) return { cleanedCode: code, annotations: new Map() };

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

// Shiki wraps each line in `<span class="line">`, with extra classes such as `highlighted` when a
// line-highlight range applies.
const LINE_BOUNDARY_PATTERN = /(?=<span class="line(?: [^"]*)?">)/;
const LINE_START_PATTERN = /^<span class="line(?: [^"]*)?">/;

/**
 * Inject annotation HTML elements after the specified lines in Shiki output.
 * Splits on `<span class="line">` boundaries (including lines that carry extra classes, such as
 * `highlighted`) and inserts annotation spans.
 */
export function injectAnnotations(html: string, annotations: Map<number, string[]>): string {
  if (annotations.size === 0) return html;

  const parts = html.split(LINE_BOUNDARY_PATTERN);
  const result: string[] = [];
  let lineIndex = 0;

  for (const part of parts) {
    if (LINE_START_PATTERN.test(part)) {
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

/**
 * Read `title="..."` (or single-quoted) out of a code fence's metastring. Returns the unescaped
 * title and the metastring with the title removed.
 */
export const parseTitle = (
  metastring: string | null | undefined,
): { title: string | null; remaining: string } => {
  if (!metastring) return { title: null, remaining: '' };
  const match = metastring.match(/(?:^|\s)title=(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/);
  const title = match ? (match[1] ?? match[2]).replace(/\\([\\"'])/g, '$1') : null;
  const remaining = match ? metastring.replace(match[0], ' ').trim() : metastring.trim();
  return { title, remaining };
};

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The language comes from the fence's info string, so it is author-controlled text that lands in
 * a quoted attribute inside a Svelte template: quotes would end the attribute and braces would
 * open an expression.
 */
const escapeAttribute = (text: string): string =>
  escapeHtml(text).replace(/"/g, '&quot;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');

const WRAPPER_CLASSES = [
  'bg-[#0d0d0d]',
  'not-prose',
  'mt-2.5',
  'mb-8',
  'text-sm/[22px]',
  'dark:border',
  'dark:border-slate-700',
];

// A horizontally scrolling region has to be reachable by keyboard, or the code that overflows it
// can only be read with a pointer. Shiki's own tabindex is switched off because the <pre> is not
// what scrolls — one of these wrappers is — so the tab stop belongs here instead.
const SCROLL_FOCUS_CLASSES = [
  'focus-visible:outline-2',
  'focus-visible:outline-offset-2',
  'focus-visible:outline-slate-500',
];

// Svelte's a11y_no_noninteractive_tabindex rule rejects tabindex on any noninteractive element,
// and the only roles it accepts (button, link) would be semantically wrong here. The rule does
// not model scrollable regions, which WCAG requires to be focusable, so this is a false positive
// — silenced per element rather than globally.
const SCROLL_IGNORE_COMMENT = '<!-- svelte-ignore a11y_no_noninteractive_tabindex -->';

const MERMAID_WRAPPER = `${SCROLL_IGNORE_COMMENT}<div data-mermaid tabindex="0" class="not-prose mt-2.5 mb-8 overflow-x-auto bg-[#0d0d0d] p-4 dark:border dark:border-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500">`;

/**
 * Wrap rendered code in the block chrome. With a title the header sits above a scrolling region;
 * without one the wrapper itself scrolls.
 */
const wrapCodeBlock = (language: string, title: string | null, content: string): string => {
  const header = title ? `<div class="code-block-header">${escapeSvelte(title)}</div>` : '';
  const attributeLanguage = escapeAttribute(language);

  if (title) {
    return `<div class="${WRAPPER_CLASSES.join(' ')}" data-language="${attributeLanguage}">${header}${SCROLL_IGNORE_COMMENT}<div class="overflow-x-auto px-5 py-5 sm:px-7.5 sm:py-7 ${SCROLL_FOCUS_CLASSES.join(' ')}" tabindex="0">${content}</div></div>`;
  }

  const classes = [
    ...WRAPPER_CLASSES,
    'overflow-x-auto',
    'px-5',
    'py-5',
    'sm:px-7.5',
    'sm:py-7',
    ...SCROLL_FOCUS_CLASSES,
  ];
  return `${SCROLL_IGNORE_COMMENT}<div class="${classes.join(' ')}" data-language="${attributeLanguage}" tabindex="0">${content}</div>`;
};

/**
 * The mdsvex `highlight.highlighter` for every fenced code block: Shiki for the languages it
 * knows, a plain `<pre>` for the rest, and a client-rendered placeholder for mermaid.
 */
export const highlightCodeBlock = async (
  code: string,
  lang: string | null | undefined,
  metastring: string | null | undefined,
): Promise<string> => {
  const language = lang || 'text';

  // Mermaid blocks render as diagrams on the client, not syntax-highlighted.
  // HTML-escape < and > so Svelte's compiler doesn't treat them as elements.
  // The client-side renderer reads via textContent, which decodes entities automatically.
  if (language === 'mermaid') {
    const escaped = escapeSvelte(code.replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    return `${MERMAID_WRAPPER}<pre class="mermaid-source" style="margin:0;color:#d6deeb;white-space:pre-wrap">${escaped}</pre></div>`;
  }

  const playgroundMetadata =
    language === 'html' ? parseTailwindPlaygroundMetadata(metastring ?? undefined) : null;
  const parsedTitle = parseTitle(metastring);
  const title = playgroundMetadata?.title ?? parsedTitle.title;
  const remainingMeta = parsedTitle.remaining;
  const { cleanedCode, annotations } = extractAnnotations(code);

  // Unsupported Shiki languages (e.g. "text") get a plain <pre> wrapper so whitespace and
  // newlines are preserved.
  if (!Object.hasOwn(bundledLanguages, language)) {
    const escaped = injectPlainTextAnnotations(escapeSvelte(escapeHtml(cleanedCode)), annotations);
    return wrapCodeBlock(
      language,
      title,
      `<pre style="background:transparent;margin:0;padding:0;color:#d6deeb"><code>${escaped}</code></pre>`,
    );
  }

  const transformers: ShikiTransformer[] = [];
  if (remainingMeta && /\{[\d,\s-]+\}/.test(remainingMeta)) {
    transformers.push(transformerMetaHighlight());
  }

  // `codeToHtml` keeps one highlighter for the whole process, so there is nothing to cache here.
  let html = escapeSvelte(
    await codeToHtml(cleanedCode, {
      lang: language,
      theme: 'night-owl',
      meta: { __raw: remainingMeta || '' },
      tabindex: false,
      transformers,
    }),
  );

  if (annotations.size > 0) {
    html = injectAnnotations(html, annotations);
  }

  return wrapCodeBlock(language, title, html);
};
