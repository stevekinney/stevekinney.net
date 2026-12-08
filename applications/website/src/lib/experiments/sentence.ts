/**
 * Ends a message with a full stop unless it already ends a sentence, so more text can follow it.
 * A parser's message often stops at a bare word, a bracket, or a colon that introduced a quote.
 */
export const closeSentence = (text: string): string => {
  const trimmed = text.trim().replace(/:$/, '');

  if (trimmed === '') return '';

  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

/** A parser's error as one sentence: its first line, since the lines after it quote the source. */
export const firstSentence = (message: string): string =>
  closeSentence(message.split('\n')[0] ?? message);

const VALUE_KINDS: Record<string, string> = {
  string: 'text',
  number: 'a number',
  boolean: 'true or false',
  object: 'an object',
  array: 'a list',
};

/**
 * A schema library's "Invalid input: expected string, received undefined" in plain words:
 * "missing (it takes text)". Only the missing-value case is rewritten, because that is the one a
 * half-filled form produces, and the library's other messages already name what is wrong.
 */
export const plainMissingValue = (message: string): string =>
  message.replace(/Invalid input: expected (\w+), received undefined/g, (_match, kind: string) => {
    const takes = VALUE_KINDS[kind];

    return takes ? `missing (it takes ${takes})` : 'missing';
  });
