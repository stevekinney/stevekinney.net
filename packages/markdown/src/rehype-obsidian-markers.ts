import { Buffer } from 'node:buffer';

/**
 * Decode a base64url payload that the Obsidian normalizer carried through markdown as a marker
 * attribute. Rejects anything that does not round-trip, so a hand-written marker fails loudly.
 */
export const decodeMarker = (encoded: string, description: string): string => {
  const failure = (): Error => new Error(`Invalid Obsidian ${description}.`);
  if (!/^[A-Za-z0-9_-]+$/u.test(encoded)) throw failure();
  const decoded = Buffer.from(encoded, 'base64url');
  if (decoded.toString('base64url') !== encoded) throw failure();
  return decoded.toString('utf8');
};
