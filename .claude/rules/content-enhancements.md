---
paths:
  - 'packages/content-enhancements/**'
  - 'applications/website/plugins/vite/**'
  - 'packages/scripts/content-enhancements-build.ts'
  - 'packages/scripts/content-enhancement-build-hash.ts'
  - 'applications/website/src/routes/writing/**'
  - 'applications/website/src/routes/courses/**'
---

# Content Enhancements

Content routes (`/writing/*`, `/courses/*`, `/courses/*/*`) render prerendered HTML inside a single `<div data-content-document>` wrapper. A runtime loader lazy-loads enhancer modules and applies them to every matching element in that wrapper.

## Wrapper rule

- **Exactly one `data-content-document` per rendered page.** The browser enhancer picks up every element matching the selector and runs enhancers independently on each, so a nested wrapper doubles every copy button, mermaid render, and tailwind playground mount.
- The integration test `tests/content-pages.spec.ts` asserts exactly one wrapper on the canonical routes. Keep that test passing.
- Do not add `data-content-document` to `src/lib/markdown/base.svelte`. That layout renders embedded HTML whose parent route already owns the wrapper. If a future `+page.md` route needs enhancement, wire `ContentEnhancements` and `data-content-document` at that page.

## Enhancer modules

- Live at `packages/content-enhancements/src/enhance-*.ts` inside `@stevekinney/content-enhancements`. Despite the name, these are **not** Svelte `use:` actions — they are plain functions `(node: HTMLElement) => { destroy: () => void } | void`, optionally async.
- `content-enhancements.ts` is the loader. It selects roots via `[data-content-document]`, filters enhancers whose selector matches any root, lazy-loads each module, and tracks `destroy` callbacks in a `WeakMap` keyed by root. `pagehide` triggers cleanup.
- `copy-code-block-as-image.ts` is a shared helper imported by both code-block and mermaid enhancements. Keep it colocated inside the package.

## Generated bundle

- `packages/scripts/content-enhancements-build.ts` (`bun run content-enhancements:build`) bundles the enhancer tree (via `Bun.build`) into `applications/website/.generated/content-enhancements/` and writes a `.build-metadata.json` sidecar (the build hash and each output file's digest) alongside the output. On subsequent runs the build is skipped when the recorded hash matches the sha256 of the inputs (`content-enhancement-build-hash.ts`) and every listed file verifies, so Turbo's cache restore remains valid.
- `sync-generated-browser-assets.ts` copies the files `.build-metadata.json` lists into `build/generated/content-enhancements/` (the sidecar itself is never copied, so it is not served to users). `finalize-website-build.ts` runs it, then `response-headers-build.ts`, as the last step of the website build.

## Vite dev-server plugins

- Live at `applications/website/plugins/vite/`. They are app-local because they encode this repository's directory layout; do not hoist to a shared package unless a second app emerges.
- `content-development-plugins.ts` returns the plugins in their intended order (`regenerate-generated-content`, `emit-generated-assets`, `serve-generated-assets`, `content-enhancements-build-hash`). Always register through the factory rather than picking individual plugins — the dev middlewares' order matters (content assets last).
- Watched inputs are literal paths, not globs (Vite's watcher disables globbing): a directory such as `packages/content-enhancements/src` is watched recursively, so a new enhancement source file is picked up for free. The regenerator adds them to the watcher itself.
- The `?v=` on the enhancement script comes from `virtual:content-enhancements-build-hash`, which reads the `hash` in `.build-metadata.json` each time it is loaded; the regenerator invalidates the module graph after a rebuild.
