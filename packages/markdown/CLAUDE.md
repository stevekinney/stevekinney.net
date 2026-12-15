# `@stevekinney/markdown` — agent notes

Remark/rehype plugins consumed by mdsvex and the content pipeline. Keep changes compatible with both entry points.

## Load-bearing constraints

- **Subpath exports stay explicit.** Every plugin has its own subpath entry (`./rehype-callouts`, `./rehype-enhance-images`, etc.). A barrel `./` export would force consumers to load every plugin at type-check time and defeat the package's lean import cost.
- **Plugins return unified `Plugin` types, but consumers see mdsvex's bundled `unified` types.** The two don't agree on `Node` shape. `svelte.config.ts` collapses the mismatch with `asPluggable` / `asPreprocess` helpers — don't refactor those away; the types reconcile at the edge, not inside this package.
- **Emit HTML safely.** Any `type: 'html'` node goes through mdsvex and Svelte. `{`, `}`, and `` ` `` must be encoded as `&#123;`, `&#125;`, `&#96;` in the emitted HTML. `remark-tailwind-playground`, the Obsidian plugins and the Shiki highlighter in `applications/website/src/lib/code-block.ts` both rely on this; new plugins must too.
- **R2 image URLs are the production path.** `rehype-enhance-images` looks up the manifest entry (keyed by repository-relative path, holding the first 16 hex chars of the SHA-256) and builds every URL with the helpers in `@stevekinney/utilities/image-manifest`. In dev, images missing from the manifest fall through to the content-assets middleware of the `serve-generated-assets` Vite plugin. Do not fabricate URLs when the manifest has no match — downstream validation depends on the absence.

## Behaviour to preserve across edits

- `rehype-callouts` (a wrapper around the `rehype-callouts` package) encodes variant (`NOTE` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`) and fold state (`+` or `-` after `]`) on separate attributes (`data-callout`, `data-collapsible`, and the native `open` on the `<details>`). Class names are a styling layer; attributes are the contract.
- `remark-fix-urls` takes the list of content roots (`svelte.config.ts` passes the writing and courses directories) and has no default. Rewrites happen relative to the file's physical location; do not try to resolve through the generated route map — the transform runs before routes exist. A file outside every root keeps its relative links as written (affiliate parameters are still added); a test pins that.
- `remark-tailwind-playground` emits a `<figure data-tailwind-playground>` holding a sandboxed `<iframe>` that points at a prebuilt static playground document from the manifest, plus the highlighted source. The runtime enhancer selects on `data-tailwind-playground`, so changing that attribute breaks it silently.
- `rehype-enhance-images`, `rehype-obsidian-identifiers` and `rehype-obsidian-math` name the source file through `source-file-name.ts` (`file.path ?? file.filename ?? file.history[0]`); `remark-tailwind-playground` reads `file.filename ?? file.path` itself. mdsvex's bundled `VFile` stores the path as `filename`, not `path` — do not "simplify" either to `file.path`.
- `rehype-enhance-images` resolves manifest keys from the `repositoryRoot` and `staticRoot` options (`svelte.config.ts` passes both); the defaults come from the working directory and exist for tests.
- `rehype-obsidian-math` is asynchronous: MathJax loads on the first document that has math, and `getObsidianMathStylesheet()` returns a memoized promise. `rehype-obsidian-markers.ts` holds `decodeMarker`, shared with the identifiers plugin; the two visitors stay separate passes because their order relative to `rehype-slug`, `rehype-unwrap-images` and the validator matters (see the comment above `rehypePlugins` in `svelte.config.ts`).
- `remark-tailwind-playground` caches the parsed manifest by path, size and modification time, so regenerating the manifest is picked up without a restart. It needs `manifestPath` or `manifest`; it has no default path.

## Obsidian pipeline rules

- `applySourceEdits` throws on overlapping edits and names the file and both offset ranges. Never rely on a later edit being dropped; skip the nested edit at the call site (footnote references inside a definition are skipped this way).
- Reference lookups go through the per-index tables in `obsidian-resolver.ts` (`findPublicationDocument`, `resolveObsidianReference`). Do not scan `publicationIndex.documents` or `.attachments` linearly; an index is treated as immutable once built.
- Trees from `parseObsidianSource` and `parseGfmMarkdown` are cached and shared. Treat them as read-only.
- `obsidian-embedded-source-marker.ts` writes and parses the HTML comment that brackets an embedded note's region (`embeddedSourceMarker`, `parseEmbeddedSourceMarker`); the path is percent-encoded so the comment cannot end early.
- Footnote lowering lives inside `obsidian-normalization.ts`; a reference it cannot pair becomes a diagnostic with the file, line and offset.

## Things that look wrong but aren't

- Some plugins take options as a tuple `[plugin, options]` while others don't. That's the unified contract — a plugin function is valid, and so is `[plugin, options]`.
- `remark-escape-comparators` is listed before `remark-gfm` in `svelte.config.ts`. `remark-gfm` only adds parser extensions and no test pins the order, so treat it as a convention; change it only with a rendered page that shows the difference.

## Modifying the package

- Unit tests live in `applications/website/src/lib/`: `remark-*.test.ts`, `rehype-*.test.ts` (including `rehype-plugin-order.test.ts`, which pins the rehype order in `svelte.config.ts`), `obsidian-*.test.ts` and `svelte-component-tags.test.ts`. Run them with `bun run test:unit`.
- Build-time coverage comes from `bun run content:validate` and the Playwright `content-pages.spec.ts` integration tests — they exercise the plugins against real site content.
