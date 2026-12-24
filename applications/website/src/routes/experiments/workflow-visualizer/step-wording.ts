/**
 * The words the diagram uses for a step, worked out from the code as written. Each one gives up,
 * rather than guessing, when the code is a shape it doesn't know.
 */

const identifier = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;

/**
 * The name of one item, from a callback's parameter such as `file` or a parameter list such as
 * `(file, index)`. A destructured parameter names no single thing, so it's just an "item".
 */
export const itemName = (parameters: string | null): string => {
  const first =
    parameters
      ?.replace(/^\(|\)$/g, '')
      .split(',')[0]
      ?.trim() ?? '';

  return identifier.test(first) ? first : 'item';
};

/** The item and the list of a plain `for…of` loop, or `null` for any other loop. */
export const forOfParts = (header: string): { item: string; list: string } | null => {
  const match = /^for \((?:const|let|var) (.+?) of (.+)\)$/s.exec(header);
  if (!match?.[1] || !match[2]) return null;

  return { item: itemName(match[1]), list: match[2] };
};

const objectConstant = /^const (\S+) = \{…\};?$/;

/**
 * The lines a code step shows. A run of object constants, such as a script's schemas, says only
 * its names, because the preview has already left out what's in them.
 */
export const codeLines = (statements: readonly string[]): string[] => {
  const lines: string[] = [];
  let names: string[] = [];

  const flush = (): void => {
    if (names.length > 0) lines.push(`const ${names.join(', ')}`);
    names = [];
  };

  for (const statement of statements) {
    const name = objectConstant.exec(statement)?.[1];
    if (name) {
      names.push(name);
    } else {
      flush();
      lines.push(statement);
    }
  }
  flush();

  return lines;
};
