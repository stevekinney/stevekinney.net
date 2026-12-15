import path from 'node:path';

/**
 * Whether a path from `path.relative(root, target)` leaves `root`. Only a whole `..` segment
 * counts, so a directory named `..hidden` is still inside.
 */
export const escapesRoot = (relativePath: string): boolean =>
  relativePath === '..' ||
  relativePath.startsWith(`..${path.sep}`) ||
  path.isAbsolute(relativePath);
