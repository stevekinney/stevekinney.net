# `@stevekinney/utilities`

Framework-agnostic TypeScript helpers shared across the website app, the content pipeline, and the plugin packages.

## Modules

| Export                   | Purpose                                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./affiliate-url`        | Adds the affiliate query parameters to links for the two partner origins.                                                                                              |
| `./content-types`        | Canonical types for routes, writing/course/lesson indexes, and the `GeneratedContent` artifact. Every package that talks about content data imports these.             |
| `./frontmatter`          | Safe parsing helpers for markdown frontmatter — `normalizePath`, `toDateString`, and the like.                                                                         |
| `./image-discovery`      | Walks a directory and returns `{ images, missing }` tuples. Shared by `sync-images`, `image-manifest-check` and `verify-image-sources`.                                |
| `./image-variants`       | The variant widths and formats, `variantObjectKey` and `parseVariantKey`, and the immutable cache policy shared by the image host Worker and the scripts.              |
| `./index-pages`          | Title and description of each index page, read by the page and the Open Graph generator.                                                                               |
| `./image-manifest`       | Types, parser, and serializer for `image-manifest.json`, plus the single image host constant and the helpers that derive every published image URL from an entry.      |
| `./metadata`             | The site's title, URL, description, author and language.                                                                                                               |
| `./open-graph-hash`      | The hash of the inputs that differ between pages' Open Graph images, shared by `<SEO>` and the generator.                                                              |
| `./pagination`           | `paginate` and `POSTS_PER_PAGE`.                                                                                                                                       |
| `./path-containment`     | `escapesRoot` for a `path.relative` result: only a whole `..` segment leaves the root, so a `..hidden` directory stays inside.                                         |
| `./response-headers`     | The one response-header policy that `response-headers-build.ts` renders into `build/_headers`.                                                                         |
| `./routes`               | Route-path normalization used in both the collector and the client-side router guards.                                                                                 |
| `./tailwind-playground`  | Build-time Tailwind playground HTML/CSS validation and canonical extraction. Browser-facing metadata and fingerprint helpers live in `./tailwind-playground-metadata`. |
| `./write-formatted-json` | Writes JSON with Prettier's formatting so generated files match the checked-in style.                                                                                  |

## Best practices

- **Runtime boundaries**: `tailwind-playground.ts` performs HTML and CSS validation at build time and must never enter a browser bundle. Its metadata, policy, and type contracts have separate exports so consumers can import only what they need. Keep other shared helpers compatible with their actual browser, Bun, and server consumers.
- **Type exports stay stable.** Everything in `content-types.ts` is a structural contract between `packages/scripts` (producer) and the website app (consumer). Schema changes need matching updates in both places, plus a regen of `.generated/content-data.json`.
- **Validation returns structured results, not thrown errors.** `image-discovery` returns `missing` arrays; `frontmatter` helpers return `null` on failure. Callers decide how strict to be.
- **Narrow imports at the call site.** Consumers should pick specific subpath exports (`@stevekinney/utilities/routes`) rather than a barrel import that pulls sharp bindings into the browser.
