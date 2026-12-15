/**
 * Orders strings by UTF-16 code unit, the same on every machine, unlike `localeCompare`. Use it
 * wherever the order feeds a hash, a cache key, a manifest or a generated file.
 */
export const compareByCodeUnit = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;
