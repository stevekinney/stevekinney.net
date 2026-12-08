import { readFileSync } from 'node:fs';

import Ajv from 'ajv';
import type { ValidateFunction } from 'ajv';
import { describe, expect, it } from 'vitest';

import { defaultConfiguration } from './configuration';
import type { Configuration } from './configuration';
import {
  designTokenFileNames,
  generateDesignTokenDocuments,
  generateDesignTokenFiles,
} from './design-token-files';
import type { DesignTokensDocument } from './design-token-files';
import { generateTheme } from './generate-theme';
import { roleNames } from './roles';

const readFixture = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

// The official schemas bundle every sub-schema under `definitions`, keyed by its $id. The
// resolver schema embeds its own copy of the format schema under the same $id, so the two
// compile in separate instances. The two format names below are annotations only: they are
// registered so Ajv stays quiet, which means they are not asserted.
const createValidator = (schema: Record<string, unknown>): ValidateFunction => {
  const ajv = new Ajv({ strict: false, allErrors: true });
  ajv.addFormat('uri-reference', true);
  ajv.addFormat('json-pointer-uri-fragment', true);
  return ajv.compile(schema);
};

const validateFormat = createValidator(readFixture('design-tokens-format.schema.json'));
const validateResolver = createValidator(readFixture('design-tokens-resolver.schema.json'));

const describeErrors = (validator: ValidateFunction): string =>
  JSON.stringify(validator.errors?.slice(0, 3));

type TokenNode = { path: string; value: unknown; type: string | undefined };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every token in a tree, with the `$type` it inherits from the nearest typed group. */
const collectTokens = (node: unknown, path: string[] = [], inherited?: string): TokenNode[] => {
  if (!isRecord(node)) return [];
  const type = typeof node.$type === 'string' ? node.$type : inherited;
  if ('$value' in node) return [{ path: path.join('.'), value: node.$value, type }];
  return Object.entries(node)
    .filter(([key]) => !key.startsWith('$'))
    .flatMap(([key, child]) => collectTokens(child, [...path, key], type));
};

const merge = (...documents: DesignTokensDocument[]): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  const mergeInto = (target: Record<string, unknown>, source: Record<string, unknown>): void => {
    for (const [key, value] of Object.entries(source)) {
      if (isRecord(value) && isRecord(target[key]) && !('$value' in value)) {
        mergeInto(target[key] as Record<string, unknown>, value);
      } else {
        target[key] = structuredClone(value);
      }
    }
  };
  for (const document of documents) mergeInto(result, document);
  return result;
};

const aliasPattern = /^\{([^{}]+)\}$/;

const assertAliasesResolve = (tree: Record<string, unknown>): number => {
  const tokens = collectTokens(tree);
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  let aliases = 0;
  for (const token of tokens) {
    if (typeof token.value !== 'string') continue;
    const match = aliasPattern.exec(token.value);
    if (!match) continue;
    aliases += 1;
    const target = byPath.get(match[1]);
    expect(target, `${token.path} -> ${match[1]}`).toBeDefined();
    expect(target?.type, `${token.path} -> ${match[1]} type`).toBe(token.type);
    expect(typeof target?.value === 'string' && aliasPattern.test(target.value)).toBe(false);
  }
  return aliases;
};

const configurations: Record<string, Configuration> = {
  default: defaultConfiguration,
  'extras and overrides': {
    ...defaultConfiguration,
    brand: '#fde047',
    harmony: 'split-complementary',
    secondary: { mode: 'derived' },
    tertiary: { mode: 'hand-picked', color: '#0b1f4b' },
    semanticOverrides: { warning: '#f59e0b', success: '#166534' },
    fonts: { ...defaultConfiguration.fonts, heading: "'Fraunces', Georgia, serif" },
  },
  'gray brand': { ...defaultConfiguration, brand: '#808080', neutralTint: 0 },
  'black brand': { ...defaultConfiguration, brand: '#000000' },
};

describe.each(Object.entries(configurations))(
  'design token files for %s',
  (_label, configuration) => {
    const theme = generateTheme(configuration);
    const documents = generateDesignTokenDocuments(theme);

    it('validates primitives, light, dark, and combined against the official format schema', () => {
      for (const name of ['primitives', 'light', 'dark', 'combined'] as const) {
        expect(validateFormat(documents[name]), `${name}: ${describeErrors(validateFormat)}`).toBe(
          true,
        );
      }
    });

    it('validates the resolver against the official resolver schema', () => {
      expect(validateResolver(documents.resolver), describeErrors(validateResolver)).toBe(true);
    });

    it('resolves every alias to a token of the same type, in the set and in the combined file', () => {
      for (const mode of ['light', 'dark'] as const) {
        const merged = merge(documents.primitives, documents[mode]);
        expect(assertAliasesResolve(merged), `${mode} aliases`).toBeGreaterThan(10);
      }
      expect(assertAliasesResolve(documents.combined)).toBeGreaterThan(20);
    });

    it('writes every color as oklch with in-range components and a six-digit hex', () => {
      const tokens = collectTokens(documents.combined).filter((token) => token.type === 'color');
      expect(tokens.length).toBeGreaterThan(200);
      for (const token of tokens) {
        if (typeof token.value === 'string') continue;
        const value = token.value as {
          colorSpace: string;
          components: number[];
          alpha?: number;
          hex: string;
        };
        expect(value.colorSpace, token.path).toBe('oklch');
        const [lightness, chroma, hue] = value.components;
        expect(lightness, token.path).toBeGreaterThanOrEqual(0);
        expect(lightness, token.path).toBeLessThanOrEqual(1);
        expect(chroma, token.path).toBeGreaterThanOrEqual(0);
        expect(hue, token.path).toBeGreaterThanOrEqual(0);
        expect(hue, token.path).toBeLessThan(360);
        expect(value.components.every(Number.isFinite)).toBe(true);
        expect(value.hex, token.path).toMatch(/^#[0-9a-f]{6}$/);
        if (value.alpha !== undefined) {
          expect(value.alpha).toBeGreaterThanOrEqual(0);
          expect(value.alpha).toBeLessThan(1);
        }
      }
    });

    it('gives every role in both mode files and aliases a role that equals a scale step', () => {
      for (const mode of ['light', 'dark'] as const) {
        const roles = collectTokens(documents[mode]).map((token) =>
          token.path.replace('role.', ''),
        );
        expect(roles).toEqual([...roleNames]);
      }
      const light = collectTokens(documents.light);
      expect(light.find((token) => token.path === 'role.secondary')?.value).toMatch(
        /^\{color\.neutral\.\d+\}$/,
      );
      expect(light.find((token) => token.path === 'role.background')?.value).toMatchObject({
        colorSpace: 'oklch',
      });
      const dark = collectTokens(documents.dark);
      expect(dark.find((token) => token.path === 'role.border')?.value).toMatchObject({
        alpha: 0.1,
      });
    });

    it('holds the brand exactly at its step', () => {
      const tokens = collectTokens(documents.primitives);
      const brand = tokens.find((token) => token.path === `color.brand.${theme.brand.step}`);
      expect((brand?.value as { hex: string }).hex).toBe(configuration.brand);
    });

    it('describes the combined light and dark groups as modes', () => {
      const { light, dark } = documents.combined as Record<string, { $description: string }>;
      for (const group of [light, dark]) {
        expect(group.$description).toContain('mode');
        expect(group.$description).toContain(designTokenFileNames.resolver);
      }
    });

    it('serializes five named files that parse back to the same documents', () => {
      const files = generateDesignTokenFiles(theme);
      expect(files.map((file) => file.fileName)).toEqual(Object.values(designTokenFileNames));
      const parsed = Object.fromEntries(
        files.map((file) => [file.fileName, JSON.parse(file.content)]),
      );
      expect(parsed[designTokenFileNames.primitives]).toEqual(documents.primitives);
      expect(parsed[designTokenFileNames.resolver]).toEqual(documents.resolver);
      expect(parsed[designTokenFileNames.combined]).toEqual(documents.combined);
    });
  },
);

describe('the resolver', () => {
  const { resolver } = generateDesignTokenDocuments(generateTheme(defaultConfiguration));

  it('points at the files, offers light and dark, and defaults to light', () => {
    expect(resolver).toMatchObject({
      version: '2025.10',
      sets: { primitives: { sources: [{ $ref: designTokenFileNames.primitives }] } },
      modifiers: {
        theme: {
          contexts: {
            light: [{ $ref: designTokenFileNames.light }],
            dark: [{ $ref: designTokenFileNames.dark }],
          },
          default: 'light',
        },
      },
      resolutionOrder: [{ $ref: '#/sets/primitives' }, { $ref: '#/modifiers/theme' }],
    });
  });
});

/** Clones a document and sets one value at a path, creating nothing that is not there. */
const withValue = (
  document: DesignTokensDocument,
  path: string[],
  value: unknown,
): DesignTokensDocument => {
  const clone = structuredClone(document);
  let node: Record<string, unknown> = clone;
  for (const key of path.slice(0, -1)) {
    const next = node[key];
    if (!isRecord(next)) throw new Error(`No ${key} on the way to ${path.join('.')}`);
    node = next;
  }
  node[path[path.length - 1]] = value;
  return clone;
};

describe('negative controls: the validators reject what they should', () => {
  const documents = generateDesignTokenDocuments(generateTheme(defaultConfiguration));

  it('rejects a three-digit hex, even when the type comes from a group', () => {
    const broken = withValue(
      documents.primitives,
      ['color', 'brand', '500', '$value', 'hex'],
      '#abc',
    );
    expect(validateFormat(broken)).toBe(false);
  });

  it('rejects a token name containing a dot', () => {
    const broken = withValue(documents.primitives, ['color', 'brand', '5.5'], {
      $value: { colorSpace: 'oklch', components: [0.5, 0.1, 100], hex: '#808080' },
    });
    expect(validateFormat(broken)).toBe(false);
  });

  it('rejects an unknown color space', () => {
    const broken = withValue(documents.light, ['role', 'background', '$value'], {
      colorSpace: 'cmyk',
      components: [0, 0, 0, 0],
    });
    expect(validateFormat(broken)).toBe(false);
  });

  it('rejects a resolver without its version and one whose default is not a string', () => {
    expect(validateResolver(withValue(documents.resolver, ['version'], undefined))).toBe(false);
    expect(
      validateResolver(withValue(documents.resolver, ['modifiers', 'theme', 'default'], 7)),
    ).toBe(false);
  });

  it('is caught by the alias check when an alias points nowhere', () => {
    const merged = merge(documents.primitives, documents.light);
    const broken = withValue(merged, ['role', 'secondary', '$value'], '{color.neutral.123}');
    expect(() => assertAliasesResolve(broken)).toThrow();
  });
});
