/** A Svelte component tag such as `<Example value={a < b} />` located in raw markup. */
type SvelteComponentTag = {
  name: string;
  start: number;
  end: number;
  selfClosing: boolean;
};

/** Index just past the `}` that closes the expression whose body starts at `from`. */
const skipExpression = (source: string, from: number): number => {
  let depth = 1;
  for (let cursor = from; cursor < source.length; cursor++) {
    const skipped = skipLiteral(source, cursor, true);
    if (skipped !== undefined) cursor = skipped - 1;
    else if (source[cursor] === '{') depth++;
    else if (source[cursor] === '}' && --depth === 0) return cursor + 1;
  }
  return source.length;
};

/**
 * Index just past the string, template literal, or (inside an expression) JavaScript comment that
 * starts at `cursor`, or undefined when none starts there. A template literal's `${}` holds an
 * expression of its own, so a quote or brace inside it cannot end the literal early.
 */
const skipLiteral = (source: string, cursor: number, inExpression: boolean): number | undefined => {
  const character = source[cursor];
  if (character === '"' || character === "'") {
    for (let at = cursor + 1; at < source.length; at++) {
      if (source[at] === '\\') at++;
      else if (source[at] === character) return at + 1;
    }
    return source.length;
  }
  if (character === '`') {
    for (let at = cursor + 1; at < source.length; at++) {
      if (source[at] === '\\') at++;
      else if (source[at] === '`') return at + 1;
      else if (source[at] === '$' && source[at + 1] === '{')
        at = skipExpression(source, at + 2) - 1;
    }
    return source.length;
  }
  if (inExpression && character === '/' && source[cursor + 1] === '/') {
    const lineEnd = source.slice(cursor).search(/[\r\n]/u);
    return lineEnd < 0 ? source.length : cursor + lineEnd;
  }
  if (inExpression && character === '/' && source[cursor + 1] === '*') {
    const close = source.indexOf('*/', cursor + 2);
    return close < 0 ? source.length : close + 2;
  }
  if (inExpression && character === '/' && startsRegularExpression(source, cursor))
    return skipRegularExpression(source, cursor);
  return undefined;
};

/** Keywords after which a `/` starts a regular expression rather than dividing. */
const keywordsBeforeOperand = new Set([
  'await',
  'case',
  'delete',
  'in',
  'instanceof',
  'new',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield',
]);

/**
 * Whether the `/` at `cursor` starts a regular expression literal. It does where an operand may
 * begin: after an operator or an opening bracket, or after a keyword such as `return`. After a
 * name, a number, a closing bracket, a string or a postfix `++` or `--` it divides.
 */
const startsRegularExpression = (source: string, cursor: number): boolean => {
  let at = cursor - 1;
  while (at >= 0 && /\s/u.test(source[at])) at--;
  if (at < 0) return true;
  // `++` and `--` before a slash are postfix (a regular expression cannot be incremented), so the
  // slash follows a value and divides.
  if ((source[at] === '+' || source[at] === '-') && source[at - 1] === source[at]) return false;
  if ('({[,;:=!&|?+-*%<>~^'.includes(source[at])) return true;
  const word = /[A-Za-z_$][\w$]*$/u.exec(source.slice(0, at + 1))?.[0];
  return word !== undefined && keywordsBeforeOperand.has(word);
};

/**
 * Index just past the regular expression literal at `cursor`, flags included, or undefined when
 * the line ends first (then it was not one). A `/` inside a `[]` class does not end it.
 */
const skipRegularExpression = (source: string, cursor: number): number | undefined => {
  let inClass = false;
  for (let at = cursor + 1; at < source.length; at++) {
    const character = source[at];
    if (character === '\n' || character === '\r') return undefined;
    if (character === '\\') at++;
    else if (character === '[') inClass = true;
    else if (character === ']') inClass = false;
    else if (character === '/' && !inClass) {
      let end = at + 1;
      while (/[a-z]/u.test(source[end] ?? '')) end++;
      return end;
    }
  }
  return undefined;
};

const openingTagStart = /<([A-Z][A-Za-z0-9_$]*(?:\.[A-Za-z0-9_$]+)*)(?=[\s/>])/gu;

/** Find component opening tags, skipping `>` and `<` inside quotes and `{}` expressions. */
const findSvelteComponentTags = (source: string): SvelteComponentTag[] => {
  const tags: SvelteComponentTag[] = [];
  for (const match of source.matchAll(openingTagStart)) {
    const start = match.index;
    if (start < (tags.at(-1)?.end ?? 0)) continue;
    let depth = 0;
    for (let cursor = start + match[0].length; cursor < source.length; cursor++) {
      const character = source[cursor];
      const skipped = skipLiteral(source, cursor, depth > 0);
      if (skipped !== undefined) cursor = skipped - 1;
      else if (character === '{') depth++;
      else if (character === '}') depth = Math.max(0, depth - 1);
      else if (character === '>' && depth === 0) {
        tags.push({
          name: match[1],
          start,
          end: cursor + 1,
          selfClosing: source[cursor - 1] === '/',
        });
        break;
      }
    }
  }
  return tags;
};

/** Blank component opening tags while preserving every offset. */
export const maskSvelteComponentTags = (source: string): string => {
  let masked = source;
  for (const tag of findSvelteComponentTags(source))
    masked = masked.slice(0, tag.start) + ' '.repeat(tag.end - tag.start) + masked.slice(tag.end);
  return masked;
};

/** Apply `transform` to the markup between component opening tags, leaving the tags untouched. */
const mapOutsideSvelteComponentTags = (
  source: string,
  transform: (segment: string) => string,
): string => {
  let result = '';
  let cursor = 0;
  for (const tag of findSvelteComponentTags(source)) {
    result += transform(source.slice(cursor, tag.start)) + source.slice(tag.start, tag.end);
    cursor = tag.end;
  }
  return result + transform(source.slice(cursor));
};

/** Locate the matching `</Name>`, ignoring text inside `{}` expressions and their string literals. */
const findMatchingClosingTag = (
  source: string,
  opening: SvelteComponentTag,
  tags: SvelteComponentTag[],
): number | undefined => {
  const closing = `</${opening.name}>`;
  const tagByStart = new Map(tags.map((tag) => [tag.start, tag]));
  let depth = 1;
  let braces = 0;
  let inTag = false;
  for (let cursor = opening.end; cursor < source.length; cursor++) {
    const character = source[cursor];
    if (braces > 0 || inTag) {
      const skipped = skipLiteral(source, cursor, braces > 0);
      if (skipped !== undefined) cursor = skipped - 1;
      else if (character === '{') braces++;
      else if (character === '}') braces = Math.max(0, braces - 1);
      else if (character === '>' && braces === 0) inTag = false;
      continue;
    }
    if (character === '{') braces++;
    else if (source.startsWith('<!--', cursor)) {
      const commentEnd = source.indexOf('-->', cursor + 4);
      if (commentEnd < 0) return undefined;
      cursor = commentEnd + 2;
    } else if (source.startsWith(closing, cursor)) {
      depth--;
      cursor += closing.length - 1;
      if (depth === 0) return cursor + 1;
    } else if (character === '<') {
      const nested = tagByStart.get(cursor);
      if (nested?.name === opening.name && !nested.selfClosing) depth++;
      if (/[A-Za-z]/u.test(source[cursor + 1] ?? '')) inTag = true;
    }
  }
  return undefined;
};

/** Component regions: self-closing tags, or an opening tag through its matching closing tag. */
export const findSvelteComponentRegions = (
  source: string,
): Array<{ start: number; end: number }> => {
  const tags = findSvelteComponentTags(source);
  const regions: Array<{ start: number; end: number }> = [];
  let covered = 0;
  for (const tag of tags) {
    if (tag.start < covered) continue;
    if (tag.selfClosing) {
      regions.push(tag);
      covered = tag.end;
      continue;
    }
    const end = findMatchingClosingTag(source, tag, tags);
    if (end !== undefined) {
      regions.push({ start: tag.start, end });
      covered = end;
    }
  }
  return regions;
};

const htmlComment = /<!--[\s\S]*?(?:-->|$)/gu;

/** Blank HTML comments and component opening tags while preserving every offset. */
export const maskProtectedMarkup = (source: string): string =>
  maskSvelteComponentTags(source.replace(htmlComment, (comment) => ' '.repeat(comment.length)));

/** Apply `transform` only to markup outside HTML comments and component opening tags. */
export const mapOutsideProtectedMarkup = (
  source: string,
  transform: (segment: string) => string,
): string => {
  let result = '';
  let cursor = 0;
  for (const comment of source.matchAll(htmlComment)) {
    result +=
      mapOutsideSvelteComponentTags(source.slice(cursor, comment.index), transform) + comment[0];
    cursor = comment.index + comment[0].length;
  }
  return result + mapOutsideSvelteComponentTags(source.slice(cursor), transform);
};
