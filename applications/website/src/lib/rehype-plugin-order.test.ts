import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compile, preprocess } from 'svelte/compiler';
import { normalizeObsidianMarkdown } from '@stevekinney/markdown/obsidian-normalization';
import { obsidianPreprocessor } from '@stevekinney/markdown/obsidian-preprocessor';
import type { PublicationDocument } from '@stevekinney/markdown/obsidian-types';
import websiteConfig from '../../svelte.config';

const repositoryRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../..');
const hostSourcePath = 'courses/agentic-engineering-playbook/host.md';
const hostFilename = path.join(repositoryRoot, hostSourcePath);

const note: PublicationDocument = {
  sourcePath: 'courses/agentic-engineering-playbook/note.md',
  route: '/note',
  source: '# A heading $x^2$\n\nInline math $\\frac{1}{2}$ after.\n',
};

// An image alone in a paragraph, a callout, a heading embedded twice (so its identifier must be
// disambiguated), and math: the combination whose plugin order matters.
const hostSource = [
  'Text before.',
  '',
  '![A diagram](assets/narrowleaf-home.png)',
  '',
  '> [!note] A callout title',
  '> Callout body.',
  '',
  '![[note]]',
  '',
  '![[note]]',
  '',
].join('\n');

let temporaryDirectory: string;
let rendered: string;

/**
 * The website's own preprocessor list, with only the generated artifact swapped for one built
 * from this test's documents. The Vite step and mdsvex, with its real plugin list and order, come
 * straight from `svelte.config.ts`.
 */
beforeAll(async () => {
  temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'rehype-plugin-order-'));
  const host: PublicationDocument = {
    sourcePath: hostSourcePath,
    route: '/host',
    source: hostSource,
  };
  const publicationIndex = { documents: [host, note], attachments: [] };
  const normalized = normalizeObsidianMarkdown(hostSource, {
    sourcePath: hostSourcePath,
    publicationIndex,
  });
  expect(normalized.diagnostics).toEqual([]);
  const artifactPath = path.join(temporaryDirectory, 'obsidian-content.json');
  await writeFile(
    artifactPath,
    JSON.stringify({ publicationIndex, documents: { [hostSourcePath]: normalized } }),
  );
  if (!Array.isArray(websiteConfig.preprocess)) throw new Error('Expected a preprocessor list.');
  const [, ...websitePreprocessors] = websiteConfig.preprocess;
  const processed = await preprocess(
    hostSource,
    [obsidianPreprocessor({ artifactPath, repositoryRoot }), ...websitePreprocessors],
    { filename: hostFilename },
  );
  compile(processed.code, { generate: 'server', filename: hostFilename });
  rendered = processed.code;
});

afterAll(async () => {
  await rm(temporaryDirectory, { recursive: true, force: true });
});

describe('website rehype plugin order', () => {
  it('turns the standalone image into a picture outside any paragraph', () => {
    expect(rendered).toContain('<picture');
    expect(rendered).not.toMatch(/<p>(?:(?!<\/p>)[\s\S])*<picture/);
  });

  it('renders the callout', () => {
    expect(rendered).toContain('data-callout="note"');
    expect(rendered).toContain('A callout title');
    expect(rendered).not.toContain('[!note]');
  });

  it('renders math and leaves no transport markers behind', () => {
    expect(rendered.match(/<mjx-container/g)?.length).toBeGreaterThanOrEqual(4);
    expect(rendered).not.toContain('data-obsidian-');
  });

  it('gives the repeated embedded heading unique identifiers', () => {
    const identifiers = [...rendered.matchAll(/<h[1-6][^>]* id="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(identifiers).toHaveLength(2);
    expect(new Set(identifiers).size).toBe(2);
  });
});
