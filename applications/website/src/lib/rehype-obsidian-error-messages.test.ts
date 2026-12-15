import { compile } from 'mdsvex';
import { describe, expect, it } from 'vitest';
import { normalizeObsidianMarkdown } from '@stevekinney/markdown/obsidian-normalization';
import rehypeObsidianIdentifiers, {
  rehypeValidateObsidianIdentifiers,
} from '@stevekinney/markdown/rehype-obsidian-identifiers';
import rehypeObsidianMath from '@stevekinney/markdown/rehype-obsidian-math';

type Plugins = NonNullable<Parameters<typeof compile>[1]>['rehypePlugins'];
const plugins = [
  rehypeObsidianIdentifiers,
  rehypeObsidianMath,
  rehypeValidateObsidianIdentifiers,
] as Plugins;

const filename = '/repository/writing/broken-note.md';

describe('Obsidian rehype error messages', () => {
  it('names the file when a document has invalid TeX', async () => {
    const normalized = normalizeObsidianMarkdown('Broken $\\frac{1$ math.', {
      sourcePath: 'writing/broken-note.md',
      publicationIndex: { documents: [], attachments: [] },
    });
    await expect(
      compile(normalized.markdown, { filename, extensions: ['.md'], rehypePlugins: plugins }),
    ).rejects.toThrow(/Invalid Obsidian TeX in .*broken-note\.md/);
  });

  it('names the file when a document repeats an HTML identifier', async () => {
    await expect(
      compile('<div id="same"></div>\n\n<div id="same"></div>\n', {
        filename,
        extensions: ['.md'],
        rehypePlugins: plugins,
      }),
    ).rejects.toThrow(/Duplicate HTML identifier 'same' in .*broken-note\.md/);
  });
});
