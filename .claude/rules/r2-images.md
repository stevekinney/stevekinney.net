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

Images are processed once by `bun images:sync`, uploaded to the R2 bucket `stevekinney-net-assets`, and referenced via `image-manifest.json` at the repo root.

## Key invariants

- **`image-manifest.json` is checked into git** and listed as an input of every Turbo task that reads it. Changes to the manifest invalidate those caches.
- **The manifest stores no URLs.** An entry is a hash, dimensions, the AVIF widths, an LQIP, and a video MIME type where one applies. `IMAGE_HOST` in `packages/utilities/image-manifest.ts` is the only place the image origin is written down; build every URL with the helpers beside it (`originalImageUrl`, `avifImageUrl`, `avifSourceSet`). Never write the host anywhere else.
- **The rehype plugin (`rehype-enhance-images`)** runs inside mdsvex during both dev and production builds. It does manifest lookups only — no sharp, no async work. Images not in the manifest are left unchanged (dev fallback via `serveContentAssets()` middleware).
- **`discoverAllImages()` returns `{ images, missing }`** — callers must handle both. Never silently drop missing file references; downstream validation depends on seeing them.
- **Object keys are content-addressed.** An object the public host already serves is the same object, so the sync checks existence with a `HEAD` request and uploads only what is missing. The host rate-limits bursts with 429; those are retried, and any other unexpected status is an error rather than a guess.
- **The hash in the manifest is truncated** (first 16 hex chars of SHA-256), not the full digest. The object key scheme is `images/{hash}/original.{ext}` and `images/{hash}/avif-{width}w.avif`.
- **`images/{hash}/source.{ext}` is the untouched source file.** For PNG and JPEG the `original` is a resized re-encode, so the source object is the only one holding the bytes the hash was computed from. `imageObjectKeys` leaves it out on purpose, so `--prune` never deletes a source. `bun images:verify` downloads and hashes every source; `bun images:pull [path...]` restores source files to their manifest paths and never overwrites an existing file.

## Dev middleware (`serveContentAssets`)

- Serves images from `/courses/`, `/content/`, and `/writing/` paths during development. If a new content directory is added, it must also be added to this middleware.

## Sync script (`bun images:sync`)

- Uploads and deletes shell out to `wrangler` (`packages/scripts/image-storage.ts`), which uses the developer's `bunx wrangler login` session, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` when set (loaded from `.env` / `.env.local` via `--env-file-if-exists`). Access is checked only when there is something to write, so an unchanged repository and `--dry-run` need no login; without access the script stops with instructions.
- Supports `--dry-run` and `--prune` flags.
- Every new or changed image also uploads its source object. Unchanged images are skipped without a request, so `--backfill-sources` exists to check and upload the source of every entry in one pass.
- Raster images (PNG/JPG) get resized to 1600px max, AVIF variants at 480/1024/1600, and a 24px WebP LQIP.
- SVG/GIF/WebP/AVIF are passthrough (upload original only).
- Videos are uploaded as-is with MIME type recorded.
- **`--prune` deletes both removed keys and changed-hash keys**, computed from the manifest diff. When an image is edited in place, the old hash-based objects become orphaned and must be cleaned up. Two paths can hold the same bytes, so an object another entry still references is not an orphan.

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
