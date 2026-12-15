# `@stevekinney/utilities` — agent notes

Shared TypeScript helpers. No framework and no side effects at module scope.

## Load-bearing constraints

- **Check a module's platform before importing it.** `image-manifest.ts` and `image-variants.ts` are imported by browser code (`image-variants.ts` also by the image host Worker), so they stay free of `node:` imports and unguarded `window` / `document` access. `frontmatter.ts`, `image-discovery.ts`, `path-containment.ts`, `write-formatted-json.ts` and `tailwind-playground-metadata.ts` import `node:` builtins and run in Bun scripts and prerendering only. If a module that must run in the browser needs Node, split it instead of smuggling platform globals in.
- **`content-types` is a contract, not a sketch.** `GeneratedContent`, `WritingIndexEntry`, `CourseIndexEntry`, and `LessonIndexEntry` define the shape of `.generated/content-data.json`. Breaking changes require rebuilding the content artifact and updating the website's server-only readers in the same commit.
- **`image-manifest` truncates the SHA to 16 hex chars.** That's the R2 object key scheme in production (`images/<hash>/source.<ext>`). Do not return the full digest; the object keys won't match.
- **`IMAGE_HOST` in `image-manifest.ts` is the only place the image origin is written down.** The manifest stores no URLs; build every image URL with the helpers in that module (`publishedImageUrl`, `resizedImageUrl`, `sourceImageUrl`, `avifSourceSet`) so moving the bucket stays a one-line change. Every URL path is a bucket key. `IMAGE_HOST` is the bucket's own domain, which serves stored objects with no Worker; `IMAGE_RENDER_HOST` is the Worker, which only the scripts name. The module is imported by browser code — keep it free of `node:` imports.
- **`response-headers.ts` is the only source of response headers.** The site is static, so `build/_headers` is rendered from it by `response-headers-build.ts` (run through `finalize-website-build.ts`). Cloudflare merges every matching rule, so a narrower rule must detach a header before setting it again.

## Behaviour to preserve across edits

- `frontmatter.normalizePath` uses POSIX separators on all platforms. Don't rely on `path.sep` — content paths are stored as `writing/foo.md`, not `writing\foo.md`.
- `routes.normalizeRoutePath` strips trailing slashes _except_ for the root `/`. The prerender entry logic depends on this distinction.
- `image-discovery.discoverAllImages` returns `{ images, missing }`. Callers iterate `missing` to surface issues; dropping that branch silently hides broken references.
- `write-formatted-json.formatJson` calls Prettier. If Prettier isn't available (e.g. a minimal CI container), it has to fall back gracefully — the current implementation throws, which is fine _only_ because Prettier is always a dev dep.

## Things that look wrong but aren't

- Some exports take absolute paths; others expect relative. Each module comments which is which, but follow the existing shape rather than "normalizing" the arguments.
- `content-types.ts` re-declares shapes that feel like they could come from Zod. That's deliberate: the package's only dependencies are small parsers (`acorn`, `parse5-sax-parser`, `postcss-value-parser`), and importing Zod just for type aliases would be a cost we don't need.

## Modifying the package

- Tests sit beside the modules they cover (`image-discovery.test.ts`, `tailwind-playground.test.ts`, run by `@stevekinney/scripts`'s `test:unit`), and the rest is covered by `content-repository.test.ts` in `@stevekinney/scripts` and the remark/rehype suite in the website app. Add tests to whichever suite already exercises the module.
- When you add a new module, mirror the export pattern in `package.json` (`./<module>` → `./<module>.ts`) so consumers have subpath imports available immediately.
