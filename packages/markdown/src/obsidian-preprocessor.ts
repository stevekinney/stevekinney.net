import { readFileSync, statSync, type Stats } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PreprocessorGroup } from 'svelte/compiler';
import type { GeneratedObsidianContent } from './obsidian-types.ts';
import { normalizeObsidianMarkdown } from './obsidian-normalization.ts';
import { findPublicationDocument } from './obsidian-resolver.ts';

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

/** Say how to produce the artifact when it is absent, instead of surfacing a bare ENOENT. */
const withMissingArtifactHint = (filename: string, error: unknown): unknown =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'
    ? new Error(
        `Obsidian content artifact not found: ${filename}. Generate it with \`bun run content:build\`.`,
        { cause: error },
      )
    : error;

export const readGeneratedObsidianContent = (filename: string): GeneratedObsidianContent => {
  try {
    return parseGeneratedObsidianContent(filename, readFileSync(filename, 'utf8'));
  } catch (error) {
    throw withMissingArtifactHint(filename, error);
  }
};

export const readGeneratedObsidianContentAsync = async (
  filename: string,
): Promise<GeneratedObsidianContent> => {
  try {
    return parseGeneratedObsidianContent(filename, await readFile(filename, 'utf8'));
  } catch (error) {
    throw withMissingArtifactHint(filename, error);
  }
};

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
      let status: Stats;
      try {
        status = statSync(options.artifactPath);
      } catch (error) {
        throw withMissingArtifactHint(options.artifactPath, error);
      }
      const nextRevision = `${status.mtimeMs}:${status.ctimeMs}:${status.size}`;
      if (!cached || revision !== nextRevision) {
        cached = readGeneratedObsidianContent(options.artifactPath);
        revision = nextRevision;
      }
      const document = findPublicationDocument(cached.publicationIndex, sourcePath);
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
