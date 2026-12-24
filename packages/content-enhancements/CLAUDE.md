# `@stevekinney/content-enhancements` — agent notes

Browser runtime that progressively enhances server-rendered content. Shipped as TypeScript source; bundled by `packages/scripts/content-enhancements-build.ts`.

## Load-bearing constraints

- **One `data-content-document` per page.** The DOM contract assumes exactly one wrapper. Nesting it (for example, by wrapping a route's content twice or adding the attribute to a shared markdown layout) doubles every enhancement because the loader processes each matching element independently.
- **Selectors drive lazy loading.** The `root.querySelector(selector)` check per enhancer in `content-enhancements.ts` gates the dynamic import. Deleting that filter will force every enhancer bundle onto every content page — a regression Turbo/Vite won't surface.
- **Every enhancer returns a destroy callback if it mutates DOM.** The loader stores callbacks in a `WeakMap` and runs them on `pagehide` (without `{ once: true }`, so bfcache restores still get a cleanup pass). New enhancers must preserve this invariant or the next navigation leaks.
- **`copy-code-block-as-image.ts` owns rendering an element as a PNG** (`renderElementAsPng`, `renderCodeBlockAsPng`). Both the code-block and mermaid enhancers import it; do not copy the rendering into individual enhancers.

- **`screensaver.ts` is the second entrypoint, and the layout loads it on every page.** It draws the band on a canvas it creates inside `[data-band-screen]`, and only then sets `data-live`, which hides the title's own fill. A browser without WebGL keeps the plain title. `crowd.ts` and `ball-game.ts` are pure and hold the logic; `band.ts` owns the DOM.
- **A client-side navigation doesn't reload the script.** `masthead.svelte` dispatches `bandchange` on `document` whenever its title changes, and the script starts over on the new band.

## Behaviour to preserve across edits

- The Mermaid placeholder (`applications/website/src/lib/code-block.ts`) escapes the source before Svelte sees it, and the enhancer reads it back from the `.mermaid-source` element's `textContent`. If the output goes through another escape pass, diagrams break.
- The code-block and mermaid enhancers each show the "copy as image" button only when the browser supports `ClipboardItem` _and_ `navigator.clipboard.write`. The module is still lazy-loaded, then it self-reports capability.
- `pagehide` cleanup must run in reverse registration order. `cleanupRoot` iterates the callbacks backwards so the most recent mutation is undone first.

## Things that look wrong but aren't

- The package exports look like `./*` so a file can be reached by name. Nothing in the build needs that: `content-enhancements-build.ts` builds `content-enhancements.ts` and `screensaver.ts` as the entrypoints with splitting, so sibling modules are co-loaded as chunks — never imported by name outside this tree.
- There's no Svelte anywhere in the package. The filename `enhance-*.ts` was inherited from the old `src/lib/actions/` location (which implied `use:` actions). These are just functions.
- Module state is explicitly not shared across roots. Every root gets its own cleanup array. Don't "optimize" by collapsing them.

## Modifying the package

- Run `bun run content-enhancements:build` from the repository root to verify the bundle still emits without errors. It reports `0 bundles, 0 artifact writes` on a cache hit — force a rebuild by deleting `applications/website/.generated/content-enhancements/`.
- Integration tests live at `applications/website/tests/content-pages.spec.ts`. They assert exactly one `data-content-document` per page and that enhancements actually mount. Update them when the DOM contract changes.
