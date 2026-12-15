---
paths:
  - 'package.json'
  - 'bunfig.toml'
  - 'bun.lock'
  - '.github/workflows/*.yml'
  - 'playwright.config.ts'
  - 'packages/scripts/validate-content.ts'
  - 'vite.config.ts'
---

# CI and tooling notes

- Commit only `bun.lock` (the text-format lockfile). `bun.lockb` is the legacy binary format; it is gitignored and should not be committed. Bun 1.3+ treats `bun.lock` as authoritative and will regenerate `bun.lockb` locally if needed.
- When mapping course lessons in the content collection (`packages/scripts/content-repository/`), use the first path segment under `courses/` as the course slug and the last segment as the lesson slug. Guard against files directly under `courses/`.
- When a local `PLAYWRIGHT_BASE_URL` (`localhost`, `127.0.0.1`, `[::1]`) omits a port, build a resolved URL with the preview port and reuse it for both `webServer.url` and `use.baseURL`. Any other host is a deployed site and keeps its scheme's port: `PLAYWRIGHT_BASE_URL=https://… PLAYWRIGHT_WEB_SERVER=0` runs the specs against it.
- Keep Node requirements consistent across `.node-version`, `CONTRIBUTING.md`, and `package.json` `engines.node`.
- If Rollup plugin types conflict with Vite types, cast the plugin to Vite's `Plugin` in `vite.config.ts`.
- `svelte.config.ts` runs through SvelteKit's own TS resolution, so there's no need to drop back to `.js` for the config itself. The rest of the CLI surface (svelte-check, vitest, rehype plugins invoked via Vite, and any worker-thread preprocessor) still requires `NODE_OPTIONS="--import tsx"` on the command that starts the process.
- On Linux CI, ensure both `@img/sharp-linux-x64` and `@img/sharp-libvips-linux-x64` are present so sharp can load its native libs.
- When `vitest.config.ts` imports `vite.config.ts`, run Vitest with `NODE_OPTIONS="--import tsx"` to avoid `.ts` loader errors.
- `bunfig.toml` sets `[test] root = "applications/website/src"` so `bun test` at the repository root doesn’t try to run Playwright specs in `applications/website/tests/`.
- The `deploy` job runs only for pushes to `main`, after `build` and `integration`. It deploys the uploaded `website-build-output` artifact with `bunx wrangler deploy` from `applications/website` — never through `bun run deploy`, which would rebuild. Keep `include-hidden-files: true` on that artifact: `build/.well-known` and the dot-directories the Playwright specs read are dropped without it.
- Cloudflare credentials belong only on the step that runs `wrangler`. Secrets cannot be read in an `if:`, so the job's first step turns their presence into an output and every later step is gated on it; a missing secret is a notice, not a failure.
- The Open Graph image cache is restored with a key that never matches plus a prefix, and saved under the digest of `.generated/open-graph/manifest.json`, so a new cache is written only when the set of images changed.
- Scope `TURBO_TOKEN` and `TURBO_TEAM` to individual workflow steps that run Turbo commands, not the install step. Use `bun install --frozen-lockfile --ignore-scripts` followed by a separate step with the Turbo credentials, as `.github/actions/setup-workspace` does with `bun run sync`. This prevents exposing secrets to arbitrary third-party lifecycle scripts during dependency installation.
