---
paths:
  - 'packages/scripts/build-report/**'
---

# Build Report Pipeline

`bun run build:report` writes `tmp/build-report/website-build-report.{json,md}` after a production build. The pipeline lives at `packages/scripts/build-report/` and is split along the real seams:

- `types.ts` — the canonical `BuildReport` shape and Turbo summary types.
- `read-turbo-summary.ts` — picks the summary (`TURBO_SUMMARY_FILE`, then the `TURBO_RUN_ID` file, then the newest `.turbo/runs/*.json` by modification time, which can pick another run's file) and parses it.
- `inspect-website-output.ts` — walks each output tree once, counts HTML pages, and returns the largest JS chunk and CSS file (gzipping only each winner). It also holds the client manifest reader and the eager versus lazy chunk split. Also exports `countFilesIfDirectoryExists` / `directoryContainsMatchingFile` used by tests.
- `inspect-playgrounds.ts` — reads the playground manifest and reports document counts and CSS sizes.
- `check-build-budget.ts` — reads the JSON report and fails when a client chunk or the stylesheet is over its limit or could not be measured (`bun run check-build-budget`).
- `create-build-report.ts` — pure assembly: input objects → `BuildReport`. No I/O.
- `render-markdown.ts` — Markdown rendering via `prose-writer`. Do not concatenate strings here; use `write.with(...)` so headings, lists, and callouts stay structurally correct.
- `build-report.ts` — the thin entrypoint: read inputs, assemble via `createBuildReport`, then `JSON.stringify` for the JSON file and `renderMarkdownReport` for the Markdown file.

Keep JSON writing inline in the entrypoint — `JSON.stringify(report, null, 2)` is not a formatting pass that needs its own module.

When the report grows a new section:

1. Extend `types.ts` with the new subtype.
2. Surface raw inputs in `inspect-website-output.ts` (or add a new reader module if the input source is new).
3. Map those into the canonical report inside `create-build-report.ts`.
4. Add the heading/list block to `render-markdown.ts` through the prose-writer API.
5. Cover the readers or the assembly step with `bun:test` specs under `packages/scripts/build-report/`.
