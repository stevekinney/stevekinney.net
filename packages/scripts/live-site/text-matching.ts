/**
 * Pure text helpers that mirror the `grep`, `sed` and `awk` semantics of the shell checks these
 * suites replace. Nothing here touches the network.
 */

/** Occurrences of a pattern, like `grep -o … | wc -l`. The pattern needs the `g` flag. */
export const countMatches = (text: string, pattern: RegExp): number =>
  text.match(pattern)?.length ?? 0;

/** Lines that match, like `grep -c`. A line is whatever sits between newlines. */
export const countMatchingLines = (text: string, matches: (line: string) => boolean): number =>
  text === '' ? 0 : text.split('\n').filter(matches).length;

/**
 * The h1 elements on a page and inside its main element, as "<page> <main>". Newlines become
 * spaces first, so the `sed` that strips everything up to the last `<main …>` start tag and
 * everything from the first `</main>` onward sees one line, as it did in the shell.
 */
export const countH1 = (html: string): string => {
  const flat = html.replaceAll('\n', ' ');
  const inMain = flat.replace(/^[\s\S]*<main[^>]*>/, '').replace(/<\/main>[\s\S]*$/, '');
  return `${countMatches(flat, /<h1[ >]/g)} ${countMatches(inMain, /<h1[ >]/g)}`;
};

export type RedirectRule = { source: string; target: string; code: string };

/** Every rule in a `_redirects` file, skipping blank and comment lines. */
export const parseRedirects = (contents: string): RedirectRule[] =>
  contents
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([source = '']) => source !== '' && !source.startsWith('#'))
    .map(([source = '', target = '', code = '']) => ({ source, target, code }));

/** An exact extensionless source: no `:`, `*` or `.`, and no trailing slash. */
export const isExactExtensionless = (source: string): boolean =>
  !/[:*.]/.test(source) && !source.endsWith('/');

/**
 * The target and status of the first rule whose source is `<source>.md`. A missing companion, and
 * one with no status code, both give empty strings, which the caller reports as `no companion`.
 */
export const markdownCompanion = (
  rules: RedirectRule[],
  source: string,
): { target: string; code: string } => {
  const companion = rules.find((rule) => rule.source === `${source}.md`);
  return { target: companion?.target ?? '', code: companion?.code ?? '' };
};
