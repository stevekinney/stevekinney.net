import { mkdtemp, mkdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mdsvex } from 'mdsvex';
import type { Code, Heading, Html, Root } from 'mdast';
import { compile, preprocess } from 'svelte/compiler';
import { VFile } from 'vfile';
import remarkTailwindPlayground from '@stevekinney/markdown/remark-tailwind-playground';
import { normalizeObsidianMarkdown } from '@stevekinney/markdown/obsidian-normalization';
import { playgroundFingerprint } from '@stevekinney/utilities/tailwind-playground-metadata';
import type { PlaygroundManifest } from '@stevekinney/utilities/tailwind-playground-types';
import websiteConfig from '../../svelte.config';

type Transform = (tree: Root, file: VFile) => void;
const testDirectory = path.dirname(new URL(import.meta.url).pathname);
const repositoryRoot = path.resolve(testDirectory, '../../../..');

const makeTree = (lang: string, meta: string | null, value: string): Root => ({
  type: 'root',
  children: [{ type: 'code', lang, meta, value } as Code],
});

const htmlNodes = (tree: Root): Html[] =>
  tree.children.filter((child): child is Html => child.type === 'html');

let temporaryDirectory: string;
let manifestPath: string;
let sourcePath: string;

const manifestFiles = {
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html':
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.css':
    'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
};

const writeManifest = async (
  examples: PlaygroundManifest['examples'],
  files: PlaygroundManifest['files'] = manifestFiles,
): Promise<void> => {
  const manifest: PlaygroundManifest = {
    version: 1,
    examples,
    files,
    configurationCount: 1,
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest)}\n`);
};

const transformWithManifest = (): Transform =>
  remarkTailwindPlayground({ manifestPath, workspaceRoot: temporaryDirectory }) as Transform;

const preprocessWithManifest = async (content: string): Promise<string> => {
  await writeFile(sourcePath, content);
  const preprocessor = mdsvex({
    extensions: ['.md'],
    remarkPlugins: [
      [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
    ] as never,
  });
  const processed = await preprocessor.markup({ content, filename: sourcePath });
  return processed?.code ?? '';
};

const run = (tree: Root, transform = transformWithManifest()): Root => {
  transform(tree, new VFile({ path: sourcePath }));
  return tree;
};

type ExampleOverrides = Partial<PlaygroundManifest['examples'][number]> & {
  css?: string;
  computedTitle?: string;
  meta?: string;
};

const example = (
  ordinal: number,
  code: string,
  overrides: ExampleOverrides = {},
): PlaygroundManifest['examples'][number] => {
  const {
    css = '',
    computedTitle = overrides.title ?? `Example ${ordinal + 1}`,
    meta = 'tailwind height=192',
    ...entryOverrides
  } = overrides;
  return {
    sourcePath: 'lesson.md',
    ordinal,
    sourceFingerprint: playgroundFingerprint(code, meta, { css, title: computedTitle }),
    height: 192,
    theme: 'light',
    title: computedTitle,
    src: '/generated/playgrounds/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html',
    cssSrc:
      '/generated/playgrounds/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.css',
    ...entryOverrides,
  };
};

describe('remarkTailwindPlayground', () => {
  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'remark-tailwind-playground-'));
    sourcePath = path.join(temporaryDirectory, 'lesson.md');
    manifestPath = path.join(temporaryDirectory, 'manifest.json');
    await mkdir(path.dirname(manifestPath), { recursive: true });
  });

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  it('wraps a tailwind code block with a static iframe figure', async () => {
    const code = '<button class="bg-blue-600">Button</button>';
    await writeManifest([
      example(0, code, {
        computedTitle: 'Building a Button preview',
        meta: 'tailwind height=192 title="Building a Button preview"',
      }),
    ]);

    const tree = run(
      makeTree('html', 'tailwind height=192 title="Building a Button preview"', code),
    );

    expect(tree.children).toHaveLength(3);
    expect(tree.children[0].type).toBe('html');
    expect(tree.children[1].type).toBe('code');
    expect(tree.children[2].type).toBe('html');

    const [opening, closing] = htmlNodes(tree);
    expect(opening.value).toContain('<figure class="tailwind-playground not-prose"');
    expect(opening.value).toContain('data-tailwind-playground');
    expect(opening.value).toContain('title="Building a Button preview"');
    expect(opening.value).toContain(
      'src="/generated/playgrounds/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.html"',
    );
    expect(opening.value).toContain('sandbox="allow-forms"');
    expect(opening.value).not.toContain('data-tailwind-playground-dark-styles');
    expect(opening.value).toMatch(
      /<\/figcaption><div class="tailwind-playground__viewport"><iframe [^>]+><\/iframe><span class="tailwind-playground__grip" aria-hidden="true"><\/span><\/div>$/,
    );
    expect(opening.value).toContain('height="192"');
    expect(opening.value).toContain('loading="eager"');
    expect(opening.value).toContain('--tailwind-playground-height:192px');
    expect(opening.value).not.toContain('>CSS</a>');
    expect(opening.value).toMatch(
      /<a class="tailwind-playground__control" href="[^"]+" target="_blank" rel="noopener noreferrer" aria-label="Open example" title="[^"]+"><svg aria-hidden="true"/,
    );
    expect(closing.value).toBe('</figure>');
  });

  it('keeps the example number apart from the heading in the caption', async () => {
    const code = '<button>Save</button>';
    const title = 'Stacking <Variants> — Example 3';
    const meta = `tailwind height=192 title="${title}"`;
    await writeManifest([example(0, code, { computedTitle: title, meta })]);
    const tree = run(makeTree('html', meta, code));

    const [opening] = htmlNodes(tree);
    expect(opening.value).toContain(
      '<span class="tailwind-playground__title" title="Stacking &lt;Variants&gt; — Example 3">' +
        '<span class="tailwind-playground__heading">Stacking &lt;Variants&gt;</span>' +
        '<span class="tailwind-playground__number">— Example 3</span></span>',
    );
  });

  it('marks a figure whose example has dark styles', async () => {
    const code = '<button class="bg-white dark:bg-black">Save</button>';
    await writeManifest([example(0, code, { hasDarkStyles: true })]);
    const tree = run(makeTree('html', 'tailwind height=192', code));

    const [opening] = htmlNodes(tree);
    expect(opening.value).toContain(
      '<figure class="tailwind-playground not-prose" data-tailwind-playground data-tailwind-playground-dark-styles>',
    );
  });

  it('renders an embedded playground using the embedded source with the host VFile', async () => {
    const code = '<button class="bg-blue-600">Embedded</button>';
    await writeFile(
      path.join(temporaryDirectory, 'target.md'),
      `~~~html tailwind height=192\n${code}\n~~~\n`,
    );
    const targetSourcePath = 'target.md';
    await writeManifest([example(0, code, { sourcePath: targetSourcePath })]);
    const normalized = normalizeObsidianMarkdown('![[target]]\n', {
      sourcePath: 'host.md',
      publicationIndex: {
        documents: [
          {
            sourcePath: targetSourcePath,
            route: '/target',
            source: await readFile(path.join(temporaryDirectory, 'target.md'), 'utf8'),
          },
          { sourcePath: 'host.md', route: '/host', source: '![[target]]\n' },
        ],
        attachments: [],
      },
    });
    const preprocessor = mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    });

    await expect(
      preprocessor.markup({ content: normalized.markdown, filename: sourcePath }),
    ).resolves.toMatchObject({
      code: expect.stringContaining('Embedded'),
    });
  });

  it('titles an embedded playground from its own heading rather than the host heading', async () => {
    const code = '<button class="bg-blue-600">Embedded</button>';
    const targetSource = `# Target Heading\n\n~~~html tailwind height=192\n${code}\n~~~\n`;
    await writeManifest([
      example(0, code, { sourcePath: 'target.md', computedTitle: 'Target Heading — Example 1' }),
    ]);
    const hostSource = '# Host Heading\n\n![[target]]\n';
    const normalized = normalizeObsidianMarkdown(hostSource, {
      sourcePath: 'host.md',
      publicationIndex: {
        documents: [
          { sourcePath: 'target.md', route: '/target', source: targetSource },
          { sourcePath: 'host.md', route: '/host', source: hostSource },
        ],
        attachments: [],
      },
    });
    const preprocessor = mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    });

    await expect(
      preprocessor.markup({ content: normalized.markdown, filename: sourcePath }),
    ).resolves.toMatchObject({ code: expect.stringContaining('Target Heading — Example 1') });
  });

  it('numbers playgrounds from zero for each occurrence of a repeated embed', async () => {
    const code = '<button class="bg-blue-600">Embedded</button>';
    const targetSource = `~~~html tailwind height=192\n${code}\n~~~\n`;
    await writeManifest([example(0, code, { sourcePath: 'target.md' })]);
    const hostSource = '![[target]]\n\n![[target]]\n';
    const normalized = normalizeObsidianMarkdown(hostSource, {
      sourcePath: 'lesson.md',
      publicationIndex: {
        documents: [
          { sourcePath: 'target.md', route: '/target', source: targetSource },
          { sourcePath: 'lesson.md', route: '/lesson', source: hostSource },
        ],
        attachments: [],
      },
    });
    const preprocessor = mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    });

    await expect(
      preprocessor.markup({ content: normalized.markdown, filename: sourcePath }),
    ).resolves.toMatchObject({ code: expect.stringContaining('Embedded') });
  });

  it('scopes named CSS playground styles to the note that defines them', async () => {
    const code = '<button class="brand">Embedded</button>';
    const meta = 'tailwind height=192 css=brand';
    const targetSource = `~~~css playground=brand\n.brand { color: red; }\n~~~\n\n~~~html ${meta}\n${code}\n~~~\n`;
    const hostSource = '~~~css playground=brand\n.brand { color: blue; }\n~~~\n\n![[target]]\n';
    await writeManifest([
      example(0, code, { sourcePath: 'target.md', css: '.brand { color: red; }', meta }),
    ]);
    const normalized = normalizeObsidianMarkdown(hostSource, {
      sourcePath: 'lesson.md',
      publicationIndex: {
        documents: [
          { sourcePath: 'target.md', route: '/target', source: targetSource },
          { sourcePath: 'lesson.md', route: '/lesson', source: hostSource },
        ],
        attachments: [],
      },
    });
    const preprocessor = mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    });

    await expect(
      preprocessor.markup({ content: normalized.markdown, filename: sourcePath }),
    ).resolves.toMatchObject({ code: expect.stringContaining('Embedded') });
  });

  it('preprocesses real course files whose generated heading titles contain apostrophes', async () => {
    const files = [
      'courses/tailwind/building-a-card-list.md',
      'courses/tailwind/building-a-card.md',
      'courses/tailwind/flexbox-aligning-individual-items.md',
      'courses/tailwind/color-mix.md',
    ];

    if (!websiteConfig.preprocess) throw new Error('Expected configured preprocessors.');

    for (const file of files) {
      const filename = path.resolve(repositoryRoot, file);
      await expect(
        preprocess(await readFile(filename, 'utf8'), websiteConfig.preprocess, { filename }),
      ).resolves.toBeTruthy();
    }
  });

  it('encodes Svelte-sensitive title characters before mdsvex compiles emitted HTML', async () => {
    const title = 'Literal {count} `tick`';
    const meta = 'tailwind height=192 title="Literal {count} `tick`"';
    const code = '<button>Button</button>';
    await writeManifest([example(0, code, { computedTitle: title, meta })]);

    const preprocessor = mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    });
    const processed = await preprocessor.markup({
      content: `~~~html ${meta}
${code}
~~~`,
      filename: sourcePath,
    });

    expect(processed?.code).toContain('Literal &#123;count&#125; &#96;tick&#96;');
    expect(() =>
      compile(processed?.code ?? '', { filename: sourcePath, generate: 'server' }),
    ).not.toThrow();
  });

  it.each([
    [
      'single quoted titles',
      "tailwind height=192 title='A single quoted title'",
      'A single quoted title',
    ],
    [
      'escaped quotes in titles',
      String.raw`tailwind height=192 title="A \"quoted\" title"`,
      'A "quoted" title',
    ],
  ])('renders %s from real mdsvex metadata', async (_, meta, title) => {
    const code = '<button>Button</button>';
    await writeManifest([example(0, code, { computedTitle: title, meta })]);

    const processed = await preprocessWithManifest(`~~~html ${meta}\n${code}\n~~~\n`);

    expect(processed).toContain(
      `<span class="tailwind-playground__title">${title.replaceAll('"', '&quot;')}</span>`,
    );
  });

  it('rejects stale manifests when linked CSS changes', async () => {
    const code = '<button class="button">Save</button>';
    await writeManifest([
      example(0, code, { css: '.button { color: red; }', meta: 'tailwind height=192 css=brand' }),
    ]);
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'code',
          lang: 'css',
          meta: 'playground=brand',
          value: '.button { color: blue; }',
        } as Code,
        { type: 'code', lang: 'html', meta: 'tailwind height=192 css=brand', value: code } as Code,
      ],
    };

    expect(() => run(tree)).toThrow(/manifest is stale/);
  });

  it('rejects stale manifests when generated heading titles change', async () => {
    const code = '<button>Save</button>';
    await writeManifest([example(0, code, { computedTitle: 'Old Heading — Example 1' })]);
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'heading',
          depth: 2,
          position: {
            start: { line: 1, column: 1, offset: 0 },
            end: { line: 1, column: 15, offset: 14 },
          },
          children: [{ type: 'text', value: 'New Heading' }],
        } as Heading,
        {
          type: 'code',
          lang: 'html',
          meta: 'tailwind height=192',
          value: code,
          position: {
            start: { line: 3, column: 1, offset: 16 },
            end: { line: 5, column: 4, offset: 60 },
          },
        } as Code,
      ],
    };

    expect(() => run(tree)).toThrow(/manifest is stale/);
  });

  it.each([
    ['named character references', 'A &amp; B', 'A & B'],
    ['numeric character references', 'A &#38; B', 'A & B'],
    ['encoded quotes', 'A &quot;B&quot;', 'A "B"'],
    ['escaped punctuation', String.raw`A \! B`, 'A ! B'],
    ['inline heading formatting', '**A** `&` _B_', 'A & B'],
    ['reference image alt text', 'A ![B][image] C', 'A B C'],
    ['authored curly apostrophes', 'A ’ B', 'A ’ B'],
    ['authored curly quotes', 'A “B”', 'A “B”'],
    ['literal three dots', 'A ... B', 'A ... B'],
    ['literal double dashes', 'A -- B', 'A -- B'],
    ['literal triple dashes', 'A --- B', 'A --- B'],
  ])('uses canonical heading text for %s through mdsvex', async (_, heading, titleText) => {
    const code = '<button>Button</button>';
    const meta = 'tailwind height=192';
    const definition = heading.includes('[image]') ? '\n[image]: /image.png\n' : '';
    const content = `## ${heading}\n\n~~~html ${meta}\n${code}\n~~~\n${definition}`;
    const title = `${titleText} — Example 1`;
    await writeManifest([example(0, code, { computedTitle: title, meta })]);

    const escapedTitle = title.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
    await expect(preprocessWithManifest(content)).resolves.toContain(`title="${escapedTitle}"`);
  });

  it('rejects stale manifests when a decoded mdsvex heading title changes', async () => {
    const code = '<button>Button</button>';
    const meta = 'tailwind height=192';
    const content = `## A &amp; B\n\n~~~html ${meta}\n${code}\n~~~\n`;
    await writeManifest([example(0, code, { computedTitle: 'A & C — Example 1', meta })]);

    await expect(preprocessWithManifest(content)).rejects.toThrow(/fingerprint changed/);
  });

  it('keeps later playground iframes lazy loaded', async () => {
    const first = '<div>First</div>';
    const second = '<div>Second</div>';
    await writeManifest(
      [
        example(0, first),
        example(1, second, {
          src: '/generated/playgrounds/eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.html',
        }),
      ],
      {
        ...manifestFiles,
        'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.html':
          'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      },
    );

    const tree: Root = {
      type: 'root',
      children: [
        { type: 'code', lang: 'html', meta: 'tailwind height=192', value: first } as Code,
        { type: 'code', lang: 'html', meta: 'tailwind height=192', value: second } as Code,
      ],
    };

    run(tree);

    const playgrounds = htmlNodes(tree).filter((node) => node.value.includes('<figure'));
    expect(playgrounds).toHaveLength(2);
    expect(playgrounds[0].value).toContain('loading="eager"');
    expect(playgrounds[1].value).toContain('loading="lazy"');
  });

  it('links authored CSS anchors before named CSS fences', async () => {
    await writeManifest([]);
    const tree = makeTree('css', 'playground=button-theme', '.button {}');

    run(tree);

    const [anchor] = htmlNodes(tree);
    expect(anchor.value).toBe('<span id="playground-css-button-theme"></span>');
  });

  it('links to authored CSS anchors from the preview toolbar', async () => {
    const code = '<button>Button</button>';
    await writeManifest([example(0, code, { cssAnchor: 'playground-css-button-theme' })]);

    const tree = run(makeTree('html', 'tailwind height=192', code));
    const [opening] = htmlNodes(tree);

    expect(opening.value).toContain('href="#playground-css-button-theme">CSS</a>');
  });

  it('gives each embed occurrence its own CSS anchor and toolbar link', async () => {
    const code = '<button class="brand">Embedded</button>';
    const meta = 'tailwind height=192 css=brand';
    const targetSource = `~~~css playground=brand\n.brand {}\n~~~\n\n~~~html ${meta}\n${code}\n~~~\n`;
    await writeManifest([
      example(0, code, {
        sourcePath: 'target.md',
        css: '.brand {}',
        meta,
        cssAnchor: 'playground-css-brand',
      }),
    ]);
    const hostSource = '![[target]]\n\n![[target]]\n';
    const normalized = normalizeObsidianMarkdown(hostSource, {
      sourcePath: 'lesson.md',
      publicationIndex: {
        documents: [
          { sourcePath: 'target.md', route: '/target', source: targetSource },
          { sourcePath: 'lesson.md', route: '/lesson', source: hostSource },
        ],
        attachments: [],
      },
    });
    const processed = await mdsvex({
      extensions: ['.md'],
      remarkPlugins: [
        [remarkTailwindPlayground, { manifestPath, workspaceRoot: temporaryDirectory }],
      ] as never,
    }).markup({ content: normalized.markdown, filename: sourcePath });

    const identifiers = [...(processed?.code ?? '').matchAll(/id="(playground-css-[^"]+)"/gu)];
    expect(identifiers).toHaveLength(2);
    expect(new Set(identifiers.map((match) => match[1])).size).toBe(2);
  });

  it('renders explicit dark-theme playgrounds with a dark iframe color scheme', async () => {
    const code = '<button>Button</button>';
    await writeManifest([
      example(0, code, {
        meta: 'tailwind height=192 theme=dark',
        theme: 'dark',
      }),
    ]);

    const tree = run(makeTree('html', 'tailwind height=192 theme=dark', code));
    const [opening] = htmlNodes(tree);

    expect(opening.value).toContain('color-scheme:dark');
  });

  it('finds playground code blocks nested below the root node', async () => {
    const code = '<button>Nested</button>';
    await writeManifest([example(0, code)]);
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'blockquote',
          children: [
            { type: 'code', lang: 'html', meta: 'tailwind height=192', value: code } as Code,
          ],
        },
      ],
    };

    run(tree);

    const quote = tree.children[0];
    if (!('children' in quote)) throw new Error('Expected blockquote children.');
    expect(quote.children.map((child) => child.type)).toEqual(['html', 'code', 'html']);
  });

  it('rejects manifest entries without canonical generated document URLs', async () => {
    const code = '<button>Button</button>';
    await writeManifest([example(0, code, { src: 'abc123.html' })]);

    expect(() => run(makeTree('html', 'tailwind height=192', code))).toThrow(
      /Invalid Tailwind playground document URL/,
    );
  });

  it('rejects manifest entries that reference assets missing from manifest files', async () => {
    const code = '<button>Button</button>';
    await writeManifest([example(0, code)], {});

    expect(() => run(makeTree('html', 'tailwind height=192', code))).toThrow(
      /missing generated asset/,
    );
  });

  it('fails when the manifest is stale', async () => {
    const code = '<div>Current</div>';
    await writeManifest([example(0, '<div>Old</div>')]);

    expect(() => run(makeTree('html', 'tailwind height=192', code))).toThrow(/manifest is stale/);
  });

  it('ignores code blocks without tailwind meta', async () => {
    await writeManifest([]);
    const tree = run(makeTree('html', null, '<div>Ignored</div>'));

    expect(tree.children).toHaveLength(1);
    expect(tree.children[0].type).toBe('code');
  });

  it('skips non-.md files before reading the manifest', () => {
    const tree = makeTree('html', 'tailwind height=192', '<div>Hello</div>');
    const transform = transformWithManifest();
    transform(tree, new VFile({ path: path.join(temporaryDirectory, 'test.svelte') }));

    expect(tree.children).toHaveLength(1);
    expect(tree.children[0].type).toBe('code');
  });

  it('names the file and line when a stale manifest rejects a block', async () => {
    const code = '<button>Stale</button>';
    await writeManifest([example(0, code)]);
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'code',
          lang: 'html',
          meta: 'tailwind height=192',
          value: '<button>Changed</button>',
          position: { start: { line: 7, column: 1 }, end: { line: 9, column: 4 } },
        } as Code,
      ],
    };
    expect(() => run(tree)).toThrow(new RegExp(`fingerprint changed.*\\(at ${sourcePath}:7\\)`));
  });

  it('reads the manifest once per change rather than once per page', async () => {
    const code = '<button>Cached</button>';
    await writeManifest([example(0, code)]);
    await utimes(manifestPath, new Date(1_700_000_000_000), new Date(1_700_000_000_000));
    const before = await stat(manifestPath);
    run(makeTree('html', 'tailwind height=192', code));

    // Same size and modification time: a cached manifest answers without reading the file again.
    await writeFile(
      manifestPath,
      (await readFile(manifestPath, 'utf8')).replace(/"height":192/, '"height":999'),
    );
    await utimes(manifestPath, before.atime, before.mtime);
    const cached = run(makeTree('html', 'tailwind height=192', code));
    expect(htmlNodes(cached)[0].value).toContain('height="192"');

    // A newer modification time means the file changed and must be read again.
    await utimes(manifestPath, before.atime, new Date(before.mtimeMs + 5000));
    const reloaded = run(makeTree('html', 'tailwind height=192', code));
    expect(htmlNodes(reloaded)[0].value).toContain('height="999"');
  });

  it('keeps a source inside a directory named with leading dots relative to the workspace', async () => {
    const code = '<button>Dots</button>';
    const dottedSource = path.join(temporaryDirectory, '..notes', 'lesson.md');
    await mkdir(path.dirname(dottedSource), { recursive: true });
    await writeFile(dottedSource, '# x\n');
    await writeManifest([example(0, code, { sourcePath: '..notes/lesson.md' })]);
    const tree = makeTree('html', 'tailwind height=192', code);
    transformWithManifest()(tree, new VFile({ path: dottedSource }));
    expect(htmlNodes(tree)[0].value).toContain('<figure');
  });

  it('requires a manifest path or a manifest', () => {
    expect(() => remarkTailwindPlayground({ workspaceRoot: temporaryDirectory })).toThrow(
      /manifestPath/,
    );
  });
});
