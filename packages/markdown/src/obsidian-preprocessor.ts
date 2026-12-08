import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PreprocessorGroup } from 'svelte/compiler';
import type { NormalizedMarkdown, PublicationIndex } from './obsidian-types.ts';
import { normalizeObsidianMarkdown } from './obsidian-normalization.ts';

export type GeneratedObsidianContent = {
  publicationIndex: PublicationIndex;
  documents: Record<string, NormalizedMarkdown>;
};

/** Load the private build artifact; it is never a browser asset. */
const parseGeneratedObsidianContent = (
  filename: string,
  contents: string,
): GeneratedObsidianContent => {
  const artifact: unknown = JSON.parse(contents);
  if (
    !artifact ||
    typeof artifact !== 'object' ||
    !('publicationIndex' in artifact) ||
    !('documents' in artifact) ||
    !artifact.publicationIndex ||
    typeof artifact.publicationIndex !== 'object' ||
    !('documents' in artifact.publicationIndex) ||
    !Array.isArray(artifact.publicationIndex.documents) ||
    !('attachments' in artifact.publicationIndex) ||
    !Array.isArray(artifact.publicationIndex.attachments) ||
    !artifact.documents ||
    typeof artifact.documents !== 'object'
  ) {
    throw new Error(`Invalid Obsidian content artifact: ${filename}`);
  }
  return artifact as GeneratedObsidianContent;
};

export const readGeneratedObsidianContent = (filename: string): GeneratedObsidianContent =>
  parseGeneratedObsidianContent(filename, readFileSync(filename, 'utf8'));

export const readGeneratedObsidianContentAsync = async (
  filename: string,
): Promise<GeneratedObsidianContent> =>
  parseGeneratedObsidianContent(filename, await readFile(filename, 'utf8'));

/** Normalize published Markdown before mdsvex, with the generated artifact as its one dependency. */
export const obsidianPreprocessor = (options: {
  artifactPath: string;
  repositoryRoot: string;
}): PreprocessorGroup => {
  let cached: GeneratedObsidianContent | undefined;
  let revision = '';
  return {
    name: 'obsidian-published-content',
    markup({ content, filename }) {
      if (!filename?.endsWith('.md')) return;
      const sourcePath = path.relative(options.repositoryRoot, filename).split(path.sep).join('/');
      const status = statSync(options.artifactPath);
      const nextRevision = `${status.mtimeMs}:${status.ctimeMs}:${status.size}`;
      if (!cached || revision !== nextRevision) {
        cached = readGeneratedObsidianContent(options.artifactPath);
        revision = nextRevision;
      }
      const document = cached.publicationIndex.documents.find(
        (item) => item.sourcePath === sourcePath,
      );
      // App-local Markdown is outside the approved publication graph.
      if (!document) return;
      const normalized =
        document.source === content
          ? cached.documents[sourcePath]
          : normalizeObsidianMarkdown(content, {
              sourcePath,
              publicationIndex: {
                ...cached.publicationIndex,
                documents: cached.publicationIndex.documents.map((item) =>
                  item === document ? { ...item, source: content } : item,
                ),
              },
            });
      if (!normalized) throw new Error(`Missing normalized Markdown for ${sourcePath}`);
      if (normalized.diagnostics.length)
        throw new Error(
          normalized.diagnostics
            .map((issue) => `${issue.file}:${issue.line}: ${issue.message}`)
            .join('\n'),
        );
      return {
        code: normalized.markdown,
        // The artifact is the only file read here: linked and embedded notes are resolved from
        // it, never from disk. Naming those notes as well made vite-plugin-svelte emit a change
        // for every note that links to a changed one, and two notes that link to each other
        // then emitted for each other until the dev server's stack overflowed.
        dependencies: [options.artifactPath],
      };
    },
  };
};
