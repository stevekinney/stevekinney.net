import { defaultConfiguration, parseConfiguration, semanticColorNames } from './configuration';
import type { Configuration } from './configuration';

/** Every query parameter the page reads. Anything else in the address is left alone. */
export const searchParameterNames = [
  'brand',
  'harmony',
  'secondary',
  'tertiary',
  'success',
  'warning',
  'info',
  'destructive',
  'tint',
  'radius',
  'sans',
  'heading',
  'mono',
  'size',
  'ratio',
  'spacing',
] as const;

export type SearchResult = {
  configuration: Configuration;
  /** Set when the address held settings that could not be read, so the page can say so. */
  notice: string | null;
  /** True when the address held at least one setting the page reads. */
  recognized: boolean;
};

const withoutHash = (hex: string): string => (hex.startsWith('#') ? hex.slice(1) : hex);

const extraColorValue = (extra: Configuration['secondary']): string | null => {
  if (extra.mode === 'off') return null;
  return extra.mode === 'derived' ? 'derived' : withoutHash(extra.color);
};

/**
 * Writes the settings that differ from the defaults as a compact query string, such as
 * `?brand=0d9488&radius=0.25`. The defaults give an empty string, so the address stays clean.
 */
export const configurationToSearch = (configuration: Configuration): string => {
  const parameters = new URLSearchParams();
  const defaults = defaultConfiguration;
  const set = (name: (typeof searchParameterNames)[number], value: string | null): void => {
    if (value !== null) parameters.set(name, value);
  };
  const changed = <Value>(value: Value, fallback: Value): boolean => value !== fallback;

  if (changed(configuration.brand, defaults.brand)) {
    set('brand', withoutHash(configuration.brand));
  }
  if (changed(configuration.harmony, defaults.harmony)) set('harmony', configuration.harmony);
  set('secondary', extraColorValue(configuration.secondary));
  set('tertiary', extraColorValue(configuration.tertiary));
  for (const name of semanticColorNames) {
    const override = configuration.semanticOverrides[name];
    if (override) set(name, withoutHash(override));
  }
  if (changed(configuration.neutralTint, defaults.neutralTint)) {
    set('tint', String(configuration.neutralTint));
  }
  if (changed(configuration.radius, defaults.radius)) set('radius', String(configuration.radius));
  for (const role of ['sans', 'heading', 'mono'] as const) {
    if (changed(configuration.fonts[role], defaults.fonts[role])) {
      set(role, configuration.fonts[role]);
    }
  }
  if (changed(configuration.typeScale.baseSize, defaults.typeScale.baseSize)) {
    set('size', String(configuration.typeScale.baseSize));
  }
  if (changed(configuration.typeScale.ratio, defaults.typeScale.ratio)) {
    set('ratio', String(configuration.typeScale.ratio));
  }
  if (changed(configuration.spacing, defaults.spacing)) {
    set('spacing', String(configuration.spacing));
  }

  const text = parameters.toString();
  return text === '' ? '' : `?${text}`;
};

/**
 * The query string to put in the address: the settings written by `configurationToSearch`,
 * with every other parameter already in the address, such as a campaign tag, left in place.
 */
export const mergeSearch = (currentSearch: string, configuration: Configuration): string => {
  const parameters = new URLSearchParams(currentSearch);
  for (const name of searchParameterNames) parameters.delete(name);
  for (const [name, value] of new URLSearchParams(configurationToSearch(configuration))) {
    parameters.set(name, value);
  }
  const text = parameters.toString();

  return text === '' ? '' : `?${text}`;
};

const numberFrom = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));

const extraColorFrom = (text: string): Configuration['secondary'] => {
  if (text === 'off') return { mode: 'off' };
  if (text === 'derived') return { mode: 'derived' };
  return { mode: 'hand-picked', color: text };
};

/**
 * The parser starts each problem with the setting's key (`brand: …`), which a tool can use and a
 * reader of the page cannot. Each problem is already a whole sentence, so the keys come off.
 */
const withoutKeys = (message: string): string => message.replace(/(^|\. )[A-Za-z][\w.]*: /g, '$1');

/**
 * Reads settings from a query string. A link that holds unreadable settings gives the defaults
 * and a notice, never a half-applied theme.
 */
export const configurationFromSearch = (search: string): SearchResult => {
  const parameters = new URLSearchParams(search);
  const recognized = searchParameterNames.some((name) => parameters.has(name));
  if (!recognized)
    return { configuration: structuredClone(defaultConfiguration), notice: null, recognized };

  const get = (name: (typeof searchParameterNames)[number]): string | null => parameters.get(name);
  const candidate: Record<string, unknown> = structuredClone(defaultConfiguration);

  const brand = get('brand');
  if (brand !== null) candidate.brand = brand;
  const harmony = get('harmony');
  if (harmony !== null) candidate.harmony = harmony;
  const secondary = get('secondary');
  if (secondary !== null) candidate.secondary = extraColorFrom(secondary);
  const tertiary = get('tertiary');
  if (tertiary !== null) candidate.tertiary = extraColorFrom(tertiary);

  const semanticOverrides: Record<string, string> = {};
  for (const name of semanticColorNames) {
    const value = get(name);
    if (value !== null) semanticOverrides[name] = value;
  }
  candidate.semanticOverrides = semanticOverrides;

  const tint = get('tint');
  if (tint !== null) candidate.neutralTint = numberFrom(tint);
  const radius = get('radius');
  if (radius !== null) candidate.radius = numberFrom(radius);
  const spacing = get('spacing');
  if (spacing !== null) candidate.spacing = numberFrom(spacing);

  candidate.fonts = {
    sans: get('sans') ?? defaultConfiguration.fonts.sans,
    heading: get('heading') ?? defaultConfiguration.fonts.heading,
    mono: get('mono') ?? defaultConfiguration.fonts.mono,
  };
  candidate.typeScale = {
    baseSize:
      get('size') === null
        ? defaultConfiguration.typeScale.baseSize
        : numberFrom(get('size') ?? ''),
    ratio:
      get('ratio') === null ? defaultConfiguration.typeScale.ratio : numberFrom(get('ratio') ?? ''),
  };

  const parsed = parseConfiguration(candidate);
  if (parsed.success) return { configuration: parsed.configuration, notice: null, recognized };
  return {
    configuration: structuredClone(defaultConfiguration),
    notice: `This link’s settings could not be read, so the defaults are shown. ${withoutKeys(parsed.message)}`,
    recognized,
  };
};
