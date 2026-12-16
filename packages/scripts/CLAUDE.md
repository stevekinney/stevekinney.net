# `@stevekinney/scripts` — agent notes

Command-line scripts that produce the website's generated artifacts. The build pipeline's scripts run under Bun. The image-manifest commands (`images:check`, `images:sync`) and the figure checker run under `node`.

## Load-bearing constraints

- **Script files are `#!/usr/bin/env bun` with the executable bit set.** The `bin` entries in `package.json` point Bun at the source file directly — removing the shebang or the mode bit breaks `bunx <command>` everywhere the script is referenced.
- **The build scripts are idempotent.** `content-build.ts` rewrites an artifact only when its bytes change. `content-enhancements-build.ts` hashes the package sources, `packages/utilities`, the lockfile and the runtime versions (`content-enhancement-build-hash.ts`, via `fast-glob`) into the `hash` of `applications/website/.generated/content-enhancements/.build-metadata.json`, and skips the bundle when the hash matches and every listed file verifies — that's what keeps Turbo's output cache valid and repeated invocations cheap. Do not rebuild unconditionally.
- **Turbo inputs mirror script inputs.** Anything a script reads has to be listed (as a glob, not an enumerated path) in `turbo.json`. A script that reads a file Turbo doesn't track will see stale cache restores.
- **`content:validate` is cached and writes nothing** (`outputs: []`). It reads the documents, `image-manifest.json`, `applications/website/static/`, the experiment `+page.svelte` files, `packages/utilities`, `packages/markdown/src` and the git history (`CONTENT_GIT_REVISION`); all are inputs. It checks image files only for existence, and they are git-ignored, so the manifest stands for them. If validation starts reading another file, add it to the task's inputs.
- **`run-with-sharp-runtime.ts` wraps the commands that load sharp.** The website build, `images:sync` and `open-graph:build` run through it. It prepends the platform-specific libvips directory onto `LD_LIBRARY_PATH` / `DYLD_LIBRARY_PATH` before spawning the child. On Linux CI, sharp loads and encodes under both Node and Bun without it (tested in #282), so it may be removable. It stays until a full build passes without it on Linux and macOS; until then, don't call sharp from a script that isn't wrapped by this runner.

## Behaviour to preserve across edits

- `sync-generated-browser-assets.ts` copies only the files `.build-metadata.json` lists, each through a temporary name and a rename, so a file is never missing mid-sync, and removes files the bundle no longer lists. It copies into `build/` only: nothing reads a copy in `.svelte-kit/output/client`.
- `build-report/inspect-website-output.ts` returns `null` for the HTML output root when `build/` contains no HTML file. The report pipeline surfaces that as `"Unavailable"`; every downstream formatter needs to handle the nulls explicitly.
- `content-repository/` emits `ContentValidationIssue` records; `content-build.ts` and `validate-content.ts` fail on any issue that is not a warning (`severity: 'warning'`), and print the warnings without failing. Never filter or suppress issues inside the collection layer — surface them, and let the caller decide.
- `open-graph-build.ts` renders an image only when `.generated/open-graph/<hash>.jpg` is missing, and removes files no route refers to. The hash already covers the template source, fonts, encoder settings, and the satori/sharp versions (`open-graph/render-digest.ts`), so there is no version to bump by hand. CI persists that directory between runs; do not make the generator clear it.
- `finalize-website-build.ts` runs after Vite's build and does two things in order: `syncGeneratedAssets`, then `writeResponseHeaders` (the headers scan the synced files). The website `build` script calls it by file path. `response-headers-build.ts` writes `build/_headers` atomically. It fails on an extensionless file with no Content-Type rule, because Cloudflare would serve that file with none.
- `image-storage.ts` is the only script module that talks to the R2 bucket: it writes by spawning `wrangler` with `NODE_OPTIONS` removed and reads by requesting the image host (the Worker in `applications/images` has its own bucket binding). Without a `wrangler login` session or `CLOUDFLARE_API_TOKEN` it throws an `ImageStorageError` with instructions; keep that a clear message, not a crash. Every request and wrangler call has a timeout, and a network failure or timeout is an `ImageStorageError` too.
- `content-build.ts` calls `process.exit(0)` at the end of `main`. Dropping this occasionally leaves the Bun process hanging on CI.

## Things that look wrong but aren't

- `@stevekinney/scripts` exposes source files as bins, not a barrel `exports` map. That's deliberate — each script is a process entrypoint, not a library function.
- `build-report/build-report.ts` does `JSON.stringify(report, null, 2)` inline rather than calling a formatter module. That _is_ the formatter; a second module would be pure pass-through.
- `figures/` breaks three rules above on purpose. It is a manual authoring tool for course figures that runs only on macOS, through the root `figures:*` scripts, so it has no `bin` entry and no Turbo inputs, and no task hashes the folder. Its builder is Python run through `uv` (it measures text with the macOS system fonts through Pillow), and `check-figures.ts` runs under plain `node` with no `tsx` loader, because `tsx` rewrites the function Playwright sends into the page and the page then fails with `__name is not defined`. See `figures/README.md`.
- `build-report/render-markdown.ts` uses `prose-writer`'s chainable builder instead of template literals. The chain looks verbose, but it keeps heading/list structure explicit — template literals silently drifted from the schema in the pre-refactor version.

## Modifying the package

- Types: `bun run check:scripts` from the repository root runs `tsc` over this package (`tsconfig.json`, `figures/` included) and the root `tests/` folder. Static Validation runs it, so a type error here fails CI.
- Unit tests: `bun test` from this directory. `content-repository.test.ts` and `build-report/build-report.test.ts` cover the two main graphs.
- `bunfig.toml` at the repository root sets `[test] root = "applications/website/src"`, so a bare `bun test` there ignores the Playwright specs; scripts here use `bun:test` directly and don't need that scope.
- When adding a new script: wire the shebang + bin entry + Turbo inputs in the same commit. A script that only a root `package.json` script runs by file path (such as `open-graph-build.ts`, run through `open-graph:build`) needs no bin entry. Otherwise the script works locally and breaks in CI, or Turbo silently returns stale output.
