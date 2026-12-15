import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  obsidianPreprocessor,
  readGeneratedObsidianContent,
  readGeneratedObsidianContentAsync,
} from '@stevekinney/markdown/obsidian-preprocessor';
import { normalizeObsidianMarkdown } from '@stevekinney/markdown/obsidian-normalization';
import type { PublicationDocument } from '@stevekinney/markdown/obsidian-types';

// Count reads of the artifact without replacing any behavior.
const { readFileSyncCalls } = vi.hoisted(() => ({ readFileSyncCalls: [] as string[] }));
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return {
    ...original,
    readFileSync: ((file: Parameters<typeof original.readFileSync>[0], ...rest: unknown[]) => {
      readFileSyncCalls.push(String(file));
      return (original.readFileSync as (...arguments_: unknown[]) => unknown)(file, ...rest);
    }) as typeof original.readFileSync,
  };
});

const repositoryRoot = '/repository';
const documentFor = (name: string, body: string): PublicationDocument => ({
  sourcePath: `writing/${name}.md`,
  route: `/${name}`,
  source: body,
});

const artifactFor = (documents: PublicationDocument[]): string => {
  const publicationIndex = { documents, attachments: [] };
  return JSON.stringify({
    publicationIndex,
    documents: Object.fromEntries(
      documents.map((document) => [
        document.sourcePath,
        normalizeObsidianMarkdown(document.source, {
          sourcePath: document.sourcePath,
          publicationIndex,
        }),
      ]),
    ),
  });
};

let temporaryDirectory: string;
let artifactPath: string;

const run = async (
  preprocessor: ReturnType<typeof obsidianPreprocessor>,
  name: string,
  content: string,
): Promise<string | undefined> => {
  const result = await preprocessor.markup?.({
    content,
    filename: path.join(repositoryRoot, 'writing', `${name}.md`),
  });
  return result?.code;
};

describe('obsidianPreprocessor artifact cache', () => {
  beforeAll(async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'obsidian-preprocessor-'));
    artifactPath = path.join(temporaryDirectory, 'obsidian-content.json');
  });

  afterAll(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  beforeEach(() => {
    readFileSyncCalls.length = 0;
  });

  it('reads the artifact once for many files, and again after the artifact changes', async () => {
    const first = documentFor('first', 'First body.\n');
    const second = documentFor('second', 'Second body.\n');
    await writeFile(artifactPath, artifactFor([first, second]));
    const preprocessor = obsidianPreprocessor({ artifactPath, repositoryRoot });

    expect(await run(preprocessor, 'first', first.source)).toContain('First body.');
    expect(await run(preprocessor, 'second', second.source)).toContain('Second body.');
    expect(await run(preprocessor, 'first', first.source)).toContain('First body.');
    expect(readFileSyncCalls.filter((file) => file === artifactPath)).toHaveLength(1);

    const changed = documentFor('first', 'Changed body, longer than before.\n');
    await writeFile(artifactPath, artifactFor([changed, second]));
    // The revision is mtime, ctime and size together, so move the mtime in case the write landed
    // within the clock's resolution of the previous one.
    const later = new Date(Date.now() + 5000);
    await utimes(artifactPath, later, later);

    expect(await run(preprocessor, 'first', changed.source)).toContain('Changed body');
    expect(readFileSyncCalls.filter((file) => file === artifactPath)).toHaveLength(2);
  });

  it('keeps a separate cache for each preprocessor instance', async () => {
    const only = documentFor('only', 'Only body.\n');
    await writeFile(artifactPath, artifactFor([only]));
    const one = obsidianPreprocessor({ artifactPath, repositoryRoot });
    const two = obsidianPreprocessor({ artifactPath, repositoryRoot });
    await run(one, 'only', only.source);
    await run(two, 'only', only.source);
    expect(readFileSyncCalls.filter((file) => file === artifactPath)).toHaveLength(2);
  });

  it('leaves Markdown outside the publication index to the later preprocessors', async () => {
    const only = documentFor('only', 'Only body.\n');
    await writeFile(artifactPath, artifactFor([only]));
    const preprocessor = obsidianPreprocessor({ artifactPath, repositoryRoot });
    expect(await run(preprocessor, 'elsewhere', 'Unpublished.\n')).toBeUndefined();
  });

  it('tells the reader how to generate an artifact that is missing', async () => {
    const preprocessor = obsidianPreprocessor({
      artifactPath: path.join(temporaryDirectory, 'absent.json'),
      repositoryRoot,
    });
    await expect(run(preprocessor, 'only', 'x')).rejects.toThrow('bun run content:build');
    expect(() =>
      readGeneratedObsidianContent(path.join(temporaryDirectory, 'absent.json')),
    ).toThrow(/absent\.json.*bun run content:build/u);
    await expect(
      readGeneratedObsidianContentAsync(path.join(temporaryDirectory, 'absent.json')),
    ).rejects.toThrow('bun run content:build');
  });

  it('names the artifact when it is not a valid artifact', async () => {
    await writeFile(artifactPath, JSON.stringify({ publicationIndex: {} }));
    const preprocessor = obsidianPreprocessor({ artifactPath, repositoryRoot });
    await expect(run(preprocessor, 'only', 'x')).rejects.toThrow(artifactPath);
  });
});
