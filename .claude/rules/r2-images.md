---
paths:
  - 'packages/scripts/sync-images.ts'
  - 'packages/scripts/image-storage.ts'
  - 'packages/scripts/check-image-manifest.ts'
  - 'packages/markdown/src/rehype-enhance-images.ts'
  - 'packages/utilities/image-discovery.ts'
  - 'packages/utilities/image-manifest.ts'
  - 'image-manifest.json'
---

# R2 Image Pipeline

`bun images:sync` uploads each image's source file to the R2 bucket `stevekinney-net-assets` and records it in `image-manifest.json` at the repo root. The image host Worker (`applications/image-host`) serves the bucket and renders every smaller size on request.

## Key invariants

- **Media files are git-ignored** under `/courses/`, `/writing/` and `/projects/` (the extensions in `ALL_ASSET_EXTENSIONS`; keep `.gitignore`, that set, and the exclusions in `turbo.json` in step). The bucket is their only home besides the author's disk. Every check, the build and the tests must pass with no image file present; a file that is present is compared with the manifest.
- **Turbo hashes git-ignored files that match `inputs`.** The content tasks exclude media extensions from their `writing/**`, `courses/**` and `projects/**` globs so a checkout with images and one without share cache keys. The manifest is the input that stands for the images.
- **The pre-commit hook cannot see staged images**, because ignored files are never staged. It runs `check-image-manifest.ts` on every commit: exit 0 is in step, exit 2 means a file on disk is missing from the manifest or has a changed hash (the hook runs the sync and stages the manifest), exit 1 is a reference to an image neither on disk nor in the manifest, which the sync cannot fix.
- **Moving Markdown changes manifest keys.** Without the image bytes on disk the sync cannot record the new path; run `bun images:pull` first.

- **`image-manifest.json` is checked into git** and listed as an input of every Turbo task that reads it. Changes to the manifest invalidate those caches.
- **The manifest stores no URLs.** An entry is a hash, dimensions, the AVIF widths, an LQIP, and a video MIME type where one applies. `IMAGE_HOST` in `packages/utilities/image-manifest.ts` is the only place the image origin is written down; build every URL with the helpers beside it (`publishedImageUrl`, `resizedImageUrl`, `sourceImageUrl`, `avifSourceSet`). Never write the host anywhere else.
- **The rehype plugin (`rehype-enhance-images`)** runs inside mdsvex during both dev and production builds. It does manifest lookups only — no sharp, no async work. Images not in the manifest are left unchanged (dev fallback via `serveContentAssets()` middleware).
- **`discoverAllImages()` returns `{ images, missing }`** — callers must handle both. Never silently drop missing file references; downstream validation depends on seeing them.
- **Object keys are content-addressed.** An object the bucket already holds is the same object, so the sync checks existence with a `HEAD` request to the image host Worker and uploads only what is missing. A 429 is retried; those are retried, and any other unexpected status is an error rather than a guess.
- **The hash in the manifest is truncated** (first 16 hex chars of SHA-256), not the full digest.
- **`images/{hash}/source.{ext}` is the only object the sync uploads**: the untouched source file. Nothing deletes a source; the sync has no prune. `bun images:verify` downloads and hashes every source; `bun images:pull [path...]` restores source files to their manifest paths and never overwrites an existing file.
- **Every published URL path is a bucket key.** A source is `images/{hash}/source.{ext}` and a resized copy is `variants/{source key}/w{width}-q85.{format}`, built by `variantObjectKey` and read by `parseVariantKey` in `packages/utilities/image-variants.ts`. `IMAGE_HOST` is the bucket's own public domain, `images.stevekinney.com`, which serves a stored object with no Worker running, so image views do not count against the Workers request limit. The image host Worker (`IMAGE_RENDER_HOST`) serves the same paths and is used only by the scripts.
- **Never ask `IMAGE_HOST` for an object that may not be stored yet.** Cloudflare caches the bucket domain's 404 for four hours, so an early request would keep failing after the upload. The scripts check, read and render through `IMAGE_RENDER_HOST`, whose 404s are `no-store`.
- **Only the variants the website links to exist**: the widths in `VARIANT_WIDTHS` (480, 800, 960, 1600) as WebP or AVIF, at one quality. The Worker renders a listed variant the first time its key is asked for and stores it under that key; any other key is a 404 and any query string a 400, because the URLs are public and each new variant costs a transformation and a stored object. To offer a new width, add it to `VARIANT_WIDTHS`; `variantObjectKey` throws for a width that is not there.
- **The sync renders variants before pages link to them.** The bucket's own domain cannot render, so `bun images:sync` asks the Worker (`IMAGE_RENDER_HOST`) for every variant of a new or changed image (`linkedVariantKeys`) and does not write the manifest if one fails. `--backfill-variants` does it for every entry and the home page portrait (`SELF_PORTRAIT`); `bun images:verify` checks them all. The Worker stores a variant before it answers, so an immutable answer means the object is in the bucket.
- **A failed transform serves the source** with `Cache-Control: public, max-age=300` and stores nothing, so the variant is tried again on a later request. This covers a spent Images allowance (5,000 unique transformations a month on the Free plan). Readers never see it, because pages link to the bucket's domain, where a missing variant is a 404; it is why the sync refuses to write the manifest until every variant renders.
- **Workers Caching is on for the host** (`"cache": { "enabled": true }` in its `wrangler.jsonc`). The edge stores each cacheable response by path and answers repeat requests without running the Worker. Every response must therefore set `Cache-Control` deliberately: immutable for stored objects and rendered variants, short for the fallback, `no-store` for refusals. The cache is per deployed version and per data center, and unit tests cannot exercise it. Cloudflare bills a cache hit as a Worker request, so it is the bucket's domain, not this cache, that keeps image views off the Free plan's daily request limit.
- **The host answers an AVIF request with WebP when the image is too large to encode as AVIF** (seen at 1600px wide). The `Content-Type` is correct, so browsers decode it; do not assume a `.avif` variant holds AVIF.
- **Older objects remain in the bucket** at `images/{hash}/original.{ext}` and `images/{hash}/avif-{width}w.avif` from before the host existed. Nothing references them.

## Dev middleware (`serveContentAssets`)

- Serves images from `/courses/`, `/content/`, and `/writing/` paths during development. If a new content directory is added, it must also be added to this middleware.

## Sync script (`bun images:sync`)

- Uploads shell out to `wrangler` (`packages/scripts/image-storage.ts`), which uses the developer's `bunx wrangler login` session, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` when set (loaded from `.env` / `.env.local` via `--env-file-if-exists`). Access is checked only when there is something to write, so an unchanged repository and `--dry-run` need no login; without access the script stops with instructions.
- Supports `--dry-run`, `--backfill-sources` to check and upload the source of every entry, including unchanged ones, and `--backfill-variants` to render every entry's variants.
- Raster images (PNG/JPG) get AVIF widths of 480/960/1600 recorded (those no wider than the source), dimensions capped at 1600px, and a 24px WebP LQIP. Nothing is resized before upload, except that a source wider than 5120px is scaled down to 5120px on disk first, so the stored source still matches the local file.
- SVG/GIF/WebP/AVIF, videos, audio and PDFs are served as stored.

## Rehype plugin gotchas

- **Preserve explicit attributes.** The plugin must carry over user-specified `loading`, `decoding`, `fetchpriority`, `width`, `height`, and any `data-*` or other attributes from the original `<img>`. Only add computed defaults when the attribute is absent.
- **`imageIndex` must increment after manifest lookup**, not before. Otherwise an unmanifested image consumes the first-image priority slot and the first real enhanced image misses `fetchpriority="high"`.
- **Use `decodeURI` consistently** (matching `image-discovery.ts`), not `decodeURIComponent`. The two decode different character sets, causing manifest key mismatches on paths with encoded reserved characters.
- **mdsvex VFile compatibility.** mdsvex passes `{ contents, filename }` to unified, but its bundled VFile stores the path as `file.filename` (not `file.path`). Read `file.path ?? file.filename ?? file.history[0]`.
- **Use `path.relative` for manifest keys**, not string replacement on absolute paths. String replacement is brittle across platforms and can yield absolute paths that never match.

## Build configuration

- The build script still needs `--max-old-space-size=4096` even though sharp no longer runs at build time — large-page prerendering can still exhaust the default heap.

## When modifying image handling

- If changing the manifest schema, update `packages/utilities/image-manifest.ts` types.
- If changing discovery logic, ensure `validate-image-compatibility.ts`, `sync-images.ts`, and `check-image-manifest.ts` all handle the updated return shape.
- The rehype plugin operates on hast (HTML AST), not Svelte AST. Use `unist-util-visit` and `hastscript` — never MagicString or manual string building.
