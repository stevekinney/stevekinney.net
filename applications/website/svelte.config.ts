import staticAdapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import rehypeObsidianIdentifiers, {
  rehypeValidateObsidianIdentifiers,
} from '@stevekinney/markdown/rehype-obsidian-identifiers';
import rehypeCallouts from '@stevekinney/markdown/rehype-callouts';
import remarkEscapeComparators from '@stevekinney/markdown/remark-escape-comparators';
import { fixMarkdownUrls } from '@stevekinney/markdown/remark-fix-urls';
import remarkTailwindPlayground from '@stevekinney/markdown/remark-tailwind-playground';
import rehypeEnhanceImages from '@stevekinney/markdown/rehype-enhance-images';
import rehypeObsidianMath from '@stevekinney/markdown/rehype-obsidian-math';
import { obsidianPreprocessor } from '@stevekinney/markdown/obsidian-preprocessor';
import type { Config } from '@sveltejs/kit';
import type { MdsvexOptions } from 'mdsvex';
import { mdsvex } from 'mdsvex';
import rehypeSlug from 'rehype-slug';
import unwrapImages from 'rehype-unwrap-images';
import remarkGfm from 'remark-gfm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { highlightCodeBlock } from './src/lib/code-block.ts';
import { url as siteUrl } from '@stevekinney/utilities/metadata';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const workspaceRoot = join(__dirname, '../..');
const imageManifestPath = join(__dirname, '../../image-manifest.json');
const playgroundManifestPath = join(__dirname, '.generated/playgrounds/manifest.json');
const strictImageManifest = process.env.NODE_ENV === 'production' || Boolean(process.env.CI);

// mdsvex bundles an older `unified` type than the remark/rehype plugins
// resolve to, so the Plugin shapes don't line up here. `asPluggable`
// collapses both worlds to a single opaque plugin entry; content:validate
// and the Playwright content-pages specs exercise the actual behaviour.
type Pluggable = NonNullable<MdsvexOptions['remarkPlugins']>[number];
const asPluggable = (value: unknown): Pluggable => value as Pluggable;
const asPreprocess = (value: unknown): NonNullable<Config['preprocess']> =>
  value as NonNullable<Config['preprocess']>;

const mdsvexOptions: MdsvexOptions = {
  extensions: ['.md'],

  remarkPlugins: [
    asPluggable(remarkEscapeComparators),
    asPluggable([fixMarkdownUrls, ['../../writing', '../../courses']]),
    asPluggable(remarkGfm),
    asPluggable([
      remarkTailwindPlayground,
      { manifestPath: playgroundManifestPath, workspaceRoot },
    ]),
  ],
  // The order is load-bearing, and `src/lib/rehype-plugin-order.test.ts` pins it:
  //   1. identifiers: restores footnote content and embed heading IDs from their markers, so
  //      rehype-slug sees real headings and does not overwrite an explicit ID.
  //   2. callouts: runs on blockquotes before anything else rewrites their content.
  //   3. slug: assigns IDs to the headings that are left.
  //   4. unwrap-images: lifts an image out of a lone paragraph so enhance-images can wrap it in a
  //      `<picture>` without producing a `<p>` that holds a `<picture>`.
  //   5. enhance-images: resolves each image against the manifest, after unwrapping.
  //   6. math: lowers math markers and renders MathJax last among the rewriters, so it never sees
  //      markers the earlier passes still need.
  //   7. validate identifiers: checks the finished tree, so it must come last.
  rehypePlugins: [
    asPluggable(rehypeObsidianIdentifiers),
    asPluggable(rehypeCallouts),
    asPluggable(rehypeSlug),
    asPluggable(unwrapImages),
    asPluggable([
      rehypeEnhanceImages,
      {
        manifestPath: imageManifestPath,
        repositoryRoot: workspaceRoot,
        staticRoot: join(__dirname, 'static'),
        firstImagePriority: true,
        strictManifest: strictImageManifest,
      },
    ]),
    asPluggable(rehypeObsidianMath),
    asPluggable(rehypeValidateObsidianIdentifiers),
  ],

  layout: {
    _: join(__dirname, './src/lib/markdown/base.svelte'),
  },

  highlight: { highlighter: highlightCodeBlock },
};

const config: Config = {
  extensions: ['.svelte', '.md'],
  // mdsvex's exported preprocessor type predates SvelteKit's PreprocessorGroup.
  preprocess: asPreprocess([
    obsidianPreprocessor({
      artifactPath: join(__dirname, '.generated/obsidian-content.json'),
      repositoryRoot: join(__dirname, '../..'),
    }),
    vitePreprocess(),
    mdsvex(mdsvexOptions),
  ]),
  kit: {
    // The site is static files only. `fallback` writes the 404 page the host
    // serves for unknown URLs; it also makes the adapter skip its own `strict`
    // check, so the guarantee that every route is prerendered comes from the
    // root layout's `prerender = true`, and from `handleHttpError` below, which
    // fails the build on any HTTP error except the few it names.
    adapter: staticAdapter({
      strict: true,
      fallback: '404.html',
    }),

    alias: {
      '@/*': 'src/*',
      '$lib/*': 'src/lib/*',
      '$lib/components': '../../packages/components',
      '$lib/components/*': '../../packages/components/*',
      '$assets/*': 'src/assets/*',
      '$courses/*': '../../courses/*',
      '$writing/*': '../../writing/*',
      'courses/*': '../../courses/*',
      $merge: 'src/lib/merge.ts',
    },

    prerender: {
      origin: siteUrl,
      handleHttpError: ({ status, path, message }) => {
        if (status === 404 && path.startsWith('/_app/immutable/assets/') && path.includes(',')) {
          return;
        }
        // Broken .md cross-references in course content — warn instead of failing
        if (status === 404 && path.endsWith('.md')) {
          console.warn(`[prerender] Broken link: ${path}`);
          return;
        }
        throw new Error(message);
      },
      handleMissingId: ({ path, id, referrers }) => {
        console.warn(
          `[prerender] Missing id "${id}" on ${path} referenced from ${referrers.join(', ')}`,
        );
      },
    },
  },
};

export default config;
