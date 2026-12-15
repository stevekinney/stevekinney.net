import type {
  NormalizationContext,
  ObsidianDiagnostic,
  PublicationAttachment,
  PublicationDocument,
  PublicationIndex,
} from './obsidian-types.ts';

export type ResolvedDocument = { kind: 'document'; document: PublicationDocument };
export type ResolvedAttachment = { kind: 'attachment'; attachment: PublicationAttachment };
export type ResolvedReference = ResolvedDocument | ResolvedAttachment;

const normalizePath = (value: string): string | undefined => {
  const parts: string[] = [];
  for (const part of value.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return undefined;
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join('/');
};

const decodeTarget = (target: string): string | undefined => {
  try {
    const decoded = decodeURIComponent(target);
    return decoded.includes('\0') || decoded.includes('\r') || decoded.includes('\n')
      ? undefined
      : decoded;
  } catch {
    return undefined;
  }
};

const withoutMarkdownSuffix = (value: string): string =>
  value.endsWith('.md') ? value.slice(0, -3) : value;

const candidatesFor = (target: string, sourcePath: string): [string[], string[]] | undefined => {
  const normalized = normalizePath(target.replace(/^\/+/, ''));
  const sourceDirectory = sourcePath.includes('/')
    ? sourcePath.slice(0, sourcePath.lastIndexOf('/'))
    : '';
  const relative = target.startsWith('/')
    ? undefined
    : normalizePath(sourceDirectory ? `${sourceDirectory}/${target}` : target);
  const variants = (value: string | undefined): string[] => (value ? [value, `${value}.md`] : []);
  if (normalized === undefined && relative === undefined) return undefined;
  return [variants(relative), variants(normalized)];
};

/** Positions into an index list, grouped by one lookup key and ascending within each key. */
const groupPositions = <Item>(
  items: readonly Item[],
  keysOf: (item: Item) => Iterable<string>,
): Map<string, number[]> => {
  const groups = new Map<string, number[]>();
  items.forEach((item, position) => {
    for (const key of new Set(keysOf(item))) {
      const group = groups.get(key);
      if (group) group.push(position);
      else groups.set(key, [position]);
    }
  });
  return groups;
};

/** Every `/static/` suffix of a path, so `endsWith('/static/' + candidate)` becomes a lookup. */
const staticSuffixes = (source: string): string[] => {
  const suffixes: string[] = [];
  for (let at = source.indexOf('/static/'); at >= 0; at = source.indexOf('/static/', at + 1))
    suffixes.push(source.slice(at + '/static/'.length));
  return suffixes;
};

const basenameOf = (sourcePath: string): string =>
  withoutMarkdownSuffix(normalizePath(sourcePath) ?? sourcePath)
    .split('/')
    .at(-1)!;

type IndexLookup = {
  documentsBySourcePath: Map<string, number[]>;
  documentsByBasename: Map<string, number[]>;
  documentsByAlias: Map<string, number[]>;
  attachmentsBySourcePath: Map<string, number[]>;
  attachmentsByStaticSuffix: Map<string, number[]>;
  attachmentsByBasename: Map<string, number[]>;
};

// A publication index is immutable once built, so its lookup tables live as long as it does.
const lookups = new WeakMap<PublicationIndex, IndexLookup>();

const lookupFor = (index: PublicationIndex): IndexLookup => {
  let lookup = lookups.get(index);
  if (!lookup) {
    lookup = {
      documentsBySourcePath: groupPositions(index.documents, (document) => [document.sourcePath]),
      documentsByBasename: groupPositions(index.documents, (document) => [
        basenameOf(document.sourcePath),
      ]),
      documentsByAlias: groupPositions(index.documents, (document) => document.aliases ?? []),
      attachmentsBySourcePath: groupPositions(index.attachments, (attachment) => [
        attachment.sourcePath.replaceAll('\\', '/'),
      ]),
      attachmentsByStaticSuffix: groupPositions(index.attachments, (attachment) =>
        staticSuffixes(attachment.sourcePath.replaceAll('\\', '/')),
      ),
      attachmentsByBasename: groupPositions(index.attachments, (attachment) => [
        attachment.sourcePath.split('/').at(-1)!,
      ]),
    };
    lookups.set(index, lookup);
  }
  return lookup;
};

/** Collect the items at every position the keys point to, in index order and without repeats. */
const gather = <Item>(
  items: readonly Item[],
  groups: ReadonlyMap<string, number[]>,
  keys: readonly string[],
): Item[] => {
  const positions = new Set<number>();
  for (const key of keys) for (const position of groups.get(key) ?? []) positions.add(position);
  return [...positions].sort((a, b) => a - b).map((position) => items[position]);
};

/** The first published document with this source path, or undefined. */
export const findPublicationDocument = (
  index: PublicationIndex,
  sourcePath: string,
): PublicationDocument | undefined => {
  const position = lookupFor(index).documentsBySourcePath.get(sourcePath)?.[0];
  return position === undefined ? undefined : index.documents[position];
};

const diagnostic = (context: NormalizationContext, message: string): ObsidianDiagnostic => ({
  file: context.sourcePath,
  line: 1,
  message,
});

const matchDocument = (target: string, context: NormalizationContext): PublicationDocument[] => {
  const candidateGroups = candidatesFor(target, context.sourcePath);
  if (!candidateGroups) return [];
  const { documents } = context.publicationIndex;
  const lookup = lookupFor(context.publicationIndex);
  for (const group of candidateGroups) {
    const exact = gather(documents, lookup.documentsBySourcePath, group);
    if (exact.length) return exact;
  }
  const targetWithoutSuffix = withoutMarkdownSuffix(normalizePath(target) ?? target);
  if (targetWithoutSuffix.includes('/')) return [];
  const basenameMatches = gather(documents, lookup.documentsByBasename, [targetWithoutSuffix]);
  if (basenameMatches.length) return basenameMatches;
  return gather(documents, lookup.documentsByAlias, [target, withoutMarkdownSuffix(target)]);
};

/** Resolve a published document or attachment without consulting the filesystem. */
export const resolveObsidianReference = (
  target: string,
  context: NormalizationContext,
  kind: 'document' | 'attachment' = 'document',
): { reference?: ResolvedReference; diagnostics: ObsidianDiagnostic[] } => {
  const decoded = decodeTarget(target.trim());
  if (!decoded) {
    return {
      diagnostics: [
        { ...diagnostic(context, `Malformed or unsafe reference: ${target}`), line: 1 },
      ],
    };
  }
  if (kind === 'attachment') {
    const candidateGroups = candidatesFor(decoded, context.sourcePath) ?? [];
    const { attachments } = context.publicationIndex;
    const lookup = lookupFor(context.publicationIndex);
    let matches: PublicationAttachment[] = [];
    for (const candidates of candidateGroups) {
      const positions = new Set<number>();
      for (const candidate of candidates)
        for (const group of [lookup.attachmentsBySourcePath, lookup.attachmentsByStaticSuffix])
          for (const position of group.get(candidate) ?? []) positions.add(position);
      matches = [...positions].sort((a, b) => a - b).map((position) => attachments[position]);
      if (matches.length) break;
    }
    if (!matches.length && !decoded.includes('/'))
      matches = gather(attachments, lookup.attachmentsByBasename, [decoded]);
    if (matches.length === 1)
      return { reference: { kind, attachment: matches[0] }, diagnostics: [] };
    return {
      diagnostics: [
        {
          ...diagnostic(
            context,
            matches.length
              ? `Ambiguous attachment: ${target}`
              : `Missing published attachment: ${target}`,
          ),
          line: 1,
        },
      ],
    };
  }
  const matches = matchDocument(decoded, context);
  if (matches.length === 1) return { reference: { kind, document: matches[0] }, diagnostics: [] };
  return {
    diagnostics: [
      {
        ...diagnostic(
          context,
          matches.length
            ? `Ambiguous published document: ${target}`
            : `Missing published document: ${target}`,
        ),
        line: 1,
      },
    ],
  };
};
