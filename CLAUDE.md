# SvelteKit Website Development Guide

## Build Commands

- `bun dev` - Start dev server on port 4444 (a linked worktree gets its own port; see Worktrees)
- `bun build` - Build for production
- `bun run preview` - Serve `applications/website/build` with `wrangler dev`, as Cloudflare will
- `bun run deploy` - Build, then `wrangler deploy` the static assets (Worker `website`)
- `bun run live:check` - Check the deployed site: Markdown twins and `llms.txt`, search signals, and the zone's Markdown rewrite (`agent-text`, `search-signals`, `zone-rewrite`; `--origin` to point elsewhere). Run it after a deploy or a zone change
- `bun lint` - Run ESLint and Prettier checks
- `bun format` - Format code with Prettier
- `bun test:unit` - Run Vitest tests
- `bun test:unit -- [test file path]` - Run specific test
- `bun storybook` - Run Storybook on port 6006
- `bun run build:report` - Write `tmp/build-report/website-build-report.{json,md}` after a build
- `bun run zone:check` - Compare the Cloudflare zone's rules with `packages/scripts/zone-rules/zone-rules.json` (needs `cf`; see Cloudflare zone rules)
- `bun images:sync` - Upload new content images to R2 through `wrangler` and rewrite `image-manifest.json`
- `bun run figures:check <id>` - Draw a course figure from its source into `tmp/figures/` and check its layout (`figures:build` writes it beside its lessons, `figures:verify` proves every source still rebuilds its published file; macOS and `uv` only, see `packages/scripts/figures/README.md`)

### Turborepo remote cache

The remote cache credential is **not ambient**. Prefix with the wrapper to get it:

```sh
with-turborepo-cache bun run build
```

`with-turborepo-cache` is a personal macOS helper on `PATH`, not a script in this
repository, so it will not exist in a fresh clone. It is a convenience, not a
requirement: the portable equivalent is exporting `TURBO_TOKEN` and `TURBO_TEAM`
yourself, and CI does exactly that from repository secrets rather than using the wrapper.

The wrapper reads `TURBO_TOKEN` from the macOS login Keychain (service
`turborepo-remote-cache`, account `TURBO_TOKEN`) and exports it along with `TURBO_TEAM`.
The Keychain item grants read access to `/usr/bin/security`, so the lookup never prompts
— backgrounded, detached, and unattended runs all work. Rotate the token with:

```sh
security add-generic-password -U -s turborepo-remote-cache -a TURBO_TOKEN -T /usr/bin/security -w
```

Without the wrapper there is no `TURBO_TOKEN`, and Turbo emits two warnings that
describe one condition — no credentials:

```
WARNING • Remote caching unavailable (Authentication failed — check TURBO_TOKEN ...)
WARNING Insufficient permissions to write to remote cache. Please verify that your role ...
```

**"Insufficient permissions" does not mean the Vercel account lacks write access.** It is
the downstream symptom of never having authenticated. A wrapped run prints
`• Remote caching enabled` and no warnings. Unwrapped runs still work — they just
fall back to the local `.turbo/cache`, so a cold build takes ~90s instead of restoring.

The remote cache is the only thing still hosted by Vercel; the site itself deploys to
Cloudflare. Two Vercel credentials left over from the old hosting are still on this
machine, and nothing reads them — not Turbo, not the build, not the deploy. Ignore them
when debugging cache behavior: an expired Vercel CLI token in
`~/Library/Application Support/com.vercel.cli/auth.json`, and an expired `VERCEL_OIDC_TOKEN`
in `.env.local`.

## Worktrees

- Create a worktree by hand with `wt switch --create <branch> --base origin/main`; Worktrunk's hook installs it.
- A worktree made by Claude Code, Codex or `git worktree add` runs `bun run worktree:bootstrap` before anything else.
- Run a worktree's dev server with `bun run dev:worktree start --wait` (then `status`, `logs`, `stop`); it prints the checkout's own URL. Agents run `wt` with `--no-hooks` and never approve hooks themselves.

Mechanics, ports and hook approval are in `packages/scripts/worktree/README.md`.

## Deployment

The site is fully static. `@sveltejs/adapter-static` is the only adapter, every route is
prerendered into `applications/website/build`, and Cloudflare serves that directory as
Workers static assets. No server code runs in production: no Worker script, no hooks, no
runtime routes. Anything that needs a server is produced at build time or does not exist.

- **`applications/website/wrangler.jsonc`** is an assets-only configuration for the Worker
  `website`, which owns the custom domain `stevekinney.com` through its `routes`. Do not add
  `main`, bindings, or a Worker script to it.
- **`bun run preview`** serves `build/` through `wrangler dev`, with the same asset rules as
  production. **`bun run deploy`** builds, then runs `wrangler deploy` with the developer's
  `wrangler login` session, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` when set.
- **CI deploys pushes to `main`.** The `deploy` job in `.github/workflows/ci.yml` uploads the
  artifact the build job produced, after the integration tests pass, and never runs for a
  pull request. It skips with a notice when the `CLOUDFLARE_API_TOKEN` or
  `CLOUDFLARE_ACCOUNT_ID` secret is missing.
- **`build/_headers` is generated.** `finalize-website-build.ts` writes it, through `response-headers-build.ts`, at the end of the build
  from the one policy in `packages/utilities/response-headers.ts`. Never hand-write a
  `_headers` file. Redirects are hand-written in `applications/website/static/_redirects`, each exact extensionless one with a `.md` companion (see Cloudflare zone rules).
- **Analytics** is Cloudflare Web Analytics, injected by Cloudflare at the edge for pages served
  from the proxied `stevekinney.com` zone. The build emits no beacon and needs no token, so the
  `*.workers.dev` URL reports nothing. The Content Security Policy allows the beacon's origins.

### Cloudflare zone rules

Four settings live in the `stevekinney.com` zone, not in the build. The three rules are recorded verbatim in `packages/scripts/zone-rules/zone-rules.json`, and `bun run zone:check` compares that file with the zone: every rule of those three phases, in order, and no rules in any other phase. It reads the zone with Cloudflare's `cf` command line (`cf auth login`, or `CLOUDFLARE_API_TOKEN` with a token that can read the zone's rulesets) and changes nothing; CI does not run it. Change a rule in the dashboard or through the API, then update `zone-rules.json` and this list in the same pull request, and run `bun run zone:check`.

- **Markdown for agents** (a URL rewrite rule, phase `http_request_transform`): a request whose `Accept` contains `text/markdown` gets the page's twin. `/` becomes `/index.md`, and any other path with no dot and no trailing slash, outside `/_app/`, `/generated/` and Cloudflare's own `/cdn-cgi/`, and other than `/writing/rss`, gets `.md` appended. `/writing/rss` is the only file the build serves at such a path; `tests/agent-text.test.ts` reads the named paths and prefixes from the rule's expression in `zone-rules.json` and fails when the build serves a file the rule would rewrite, so the rule and the build change together. The rewrite runs before `_redirects`, so every exact extensionless redirect needs a `.md` companion (the same test file fails one without), and every response carries `Vary: Accept`. It is two rules, one for `/` and one for every other path; to turn it off, disable both under Rules in the dashboard, or `PUT` the zone's `http_request_transform` entrypoint with no rules.
- **www to apex** (a redirect rule, phase `http_request_dynamic_redirect`): `www.stevekinney.com` answers 308 with the same path and query on `https://stevekinney.com`.
- **Do not cache missing immutable chunks** (a response header rule, phase `http_response_headers_transform`): a 404 under `/_app/immutable/` gets `Cache-Control: public, max-age=0, must-revalidate`, replacing the year-long lifetime `_headers` gives every path there.
- **Crawler Hints** (Caching → Configuration) is on (since 2026-12-15), so Cloudflare tells IndexNow search engines when a page changes. It is a dashboard setting that an API token cannot change.

### Search engines

The site is the URL-prefix property `https://stevekinney.com/` in Google Search Console, with `sitemap.xml` submitted, and Bing Webmaster Tools imported that property and its sitemap from Search Console (both 2026-12-15). Ownership rests on the `google-site-verification` TXT record on the apex in the zone's DNS, not on any file or tag in the build: deleting that record unverifies the site in both. Bing learns of changed pages through Crawler Hints' IndexNow notices; nothing in the build submits to IndexNow.

## Images

Content images, videos, audio and PDFs are not in git: `.gitignore` excludes them under
`courses/`, `writing/` and `projects/`, and a fresh clone builds from `image-manifest.json`
alone. `bun images:pull` downloads the files to their manifest paths (no credential needed);
run it in a new checkout or worktree before editing images or moving Markdown. The pre-commit
hook runs the sync when a commit stages Markdown, an image or the manifest and a referenced file on disk is new or changed. `bun images:sync` uploads each image's
source file with `wrangler` to the R2 bucket `stevekinney-net-assets` and records it in
`image-manifest.json`. Every image URL path is a bucket key: a source is
`images/<hash>/source.<ext>` and a resized copy is `variants/<source key>/w960-q85.avif`. The
image host Worker in `applications/images` renders a resized copy the first time its key is
asked for and stores it there; it renders only the widths in `VARIANT_WIDTHS`
(`packages/utilities/image-variants.ts`). The sync asks for every copy before a page links to it,
and pages load them from the bucket's own domain, `images.stevekinney.com` (`IMAGE_HOST`), where
no Worker runs.
The manifest stores no URLs — only a hash, dimensions, AVIF widths, and an LQIP. `IMAGE_HOST` in `packages/utilities/image-manifest.ts` is the only place the
image origin is written down, and the helpers beside it derive every published URL. See
`.claude/rules/r2-images.md`.

## Code Style

- **Formatting**: Two-space indentation, single quotes, trailing commas, 100-character lines (enforced by `.prettierrc`)
- **Naming**: Use kebab-case for files, camelCase for variables
- **Types**: Strict TypeScript with explicit return types
- **Imports**: Group imports (svelte/library/internal)
- **Components**: Use Svelte 5 with typed props
- **Error handling**: Use proper error types and bubbling
- **State management**: Prefer Svelte stores for shared state
- **CSS**: Use Tailwind with class-variance-authority for variants

## Monorepo Layout

Workspaces live under `applications/*` and `packages/*`.

- `applications/website/` — the SvelteKit site. Routes, components, and the prerendered content pipeline all live here.
- `applications/website/plugins/vite/` — Vite dev-server plugins that keep the content pipeline alive during development. They are app-local because they assume this repository's layout; they are not a shared package. `content-development-plugins.ts` returns them in their intended order — register through that factory rather than picking individual plugins.
- `packages/content-enhancements/` — `@stevekinney/content-enhancements`. Browser-side progressive enhancement for prerendered HTML. `content-enhancements.ts` is the loader; the `enhance-*.ts` files are plain `(node) => { destroy }` functions (not Svelte `use:` actions, despite the older filenames). `copy-code-block-as-image.ts` is a shared helper used by both code-block and mermaid enhancements. `packages/scripts/content-enhancements-build.ts` bundles the package into `applications/website/.generated/content-enhancements/`.
- `packages/markdown/` — `@stevekinney/markdown`. mdsvex/remark/rehype transforms consumed by `svelte.config.ts` and the content pipeline (rehype-callouts, remark-escape-comparators, remark-fix-urls, remark-tailwind-playground, rehype-enhance-images), plus the Obsidian family: the `obsidian-*` normalizer and preprocessor that run before mdsvex, and `rehype-obsidian-identifiers` and `rehype-obsidian-math`, which run in it.
- `packages/scripts/` — the Bun-driven content pipeline. `content-build.ts` generates the content data, Obsidian and playground inputs under `applications/website/.generated/`, and the other `*-build.ts` scripts generate the rest; `content-repository/` holds the collection and validation graph; `build-report/` holds the decomposed post-build report pipeline. `figures/` holds the sources of the courses' drawn figures and the manual tools that build and check them; nothing in the site build or CI runs it.
- `packages/components/` and `packages/utilities/` — shared Svelte components and TypeScript utilities.

## Content Pipeline

The generated-content pipeline is the seam that makes prerendering deterministic and fast:

1. **Collect** (`packages/scripts/content-repository/collect.ts`): walk `writing/`, `courses/` and `projects/`, parse frontmatter, build routes, and surface validation issues. Dates come from Git history: the root scripts run through `run-with-content-history.ts`, which unshallows a shallow clone and passes the newest commit that touched Markdown, TOML or the route folder of a page with no Markdown (each experiment, privacy and terms, whose sitemap dates come from that history) as `CONTENT_GIT_REVISION`, so any other code-only commit keeps the same Turbo hashes. Only tasks that list that variable in their `env` in `turbo.json` hash it.
2. **Build** (`packages/scripts/content-build.ts`): emit `.generated/content-data.json`, `obsidian-content.json`, `obsidian-math.css`, `playground-inputs.json` and `site-tailwind-candidates.txt`; each file is rewritten only when its bytes change. Separate tasks build the rest: `playgrounds-build.ts` compiles the playground documents, and `content-enhancements-build.ts` bundles `.generated/content-enhancements/`, skipping the bundle when its input hash (the package sources, `packages/utilities`, the lockfile and runtime versions) matches the hash in the sidecar `.build-metadata.json`, so Turbo's cache restore keeps working and repeated invocations are no-ops.
   **Open Graph images** (`packages/scripts/open-graph-build.ts`) are a separate step after content build: one JPEG per page in `.generated/open-graph/<hash>.jpg` plus a route-to-hash `manifest.json`. The hash covers the page's title and description and a render digest of the template source, the font bytes, the encoder settings, and the satori/sharp versions, so an image is rendered only when its file is missing and nothing is bumped by hand. `<SEO>` rebuilds the same hash from its own props for the `?v=` value — a page and the generator must therefore agree on the title and description (`open-graph/routes.ts`). Vite emits each image at `<page path>/open-graph.jpg` with the client bundle.
3. **Serve** in dev: `applications/website/plugins/vite/` plugins watch content and enhancement sources, re-run the build script on change, and serve the generated bundle and workspace images under stable URL prefixes. In production `finalize-website-build.ts` copies the bundle into the static adapter output (`sync-generated-browser-assets.ts`), then writes `_headers`.
4. **Render** while prerendering: server-only routes call `renderWritingDocument` / `renderCourseDocument` / `renderLessonDocument` in `applications/website/src/lib/server/content-documents.ts`, which renders the mdsvex-compiled Svelte module to HTML. The route wraps the HTML in a single `<div data-content-document>` — never nest this element, the browser-side enhancer walks every match independently.
5. **Enhance** in the browser: `content-enhancements.ts` lazy-loads the matching enhancers, runs them once per content document, and tracks their `destroy` callbacks for cleanup on `pagehide`.
6. **Agent text**: every page also exists as Markdown. `src/lib/server/agent-text.ts` renders the twins of posts, courses, lessons, projects and the listing pages, plus `/llms.txt` and each course's `llms.txt` index, from the generated content data and `$lib/experiments/registry`, with links made absolute by `src/lib/server/markdown-links.ts`. After the Vite build, `finalize-website-build.ts` runs `agent-text-build.ts`, which writes a twin from the rendered `<main>` for any page left without one. Twins live at the page's path plus `.md` (`/index.md` for the home page) and are never redirects. Per-page `llms.txt` files are gone, redirected by `static/_redirects`. `tests/agent-text.test.ts` (run by the Build job through `bunx vitest run --dir tests`) proves the set of pages equals the set of twins, every link is absolute, every sitemap URL is reachable from an index, and every page's head links exist.

## Architecture

- SvelteKit with file-based routing, prerendered by `adapter-static` and served by Cloudflare as static assets
- MDSvex for markdown content (layouts live in `src/lib/markdown/`)
- TypeScript for type safety
- Vitest (website) and `bun:test` (scripts) for unit testing
- Playwright for integration tests under `applications/website/tests/`
- Storybook for component documentation
- Turbo for task orchestration — every cacheable task lists its inputs explicitly in `turbo.json`, and the dev regenerator in `applications/website/plugins/vite/content-development-plugins.ts` mirrors the content, playground, enhancement and Open Graph inputs, so a new input goes in both.

## Testing Checkpoints

- **`bun run continuous-integration:validate`** runs content validation, the image manifest check, lint, svelte-check, `tsc` over `packages/scripts` and `tests/` (`bun run check:scripts`), and all unit tests concurrently (`packages/scripts/run-in-parallel.ts`; it exits with the first failing command's code). Run this before pushing structural changes.
- **`bun run test:integration`** runs Playwright specs in `applications/website/tests/`. Content-page specs assert exactly one `data-content-document` wrapper per page — this is a regression guard against nested wrappers that would run enhancers twice.
- **`bun run test:build-output`** builds, then runs `bunx vitest run --dir tests`: the post-build tests under `tests/` that read `applications/website/build` (Open Graph metadata, agent text). The Build job in CI runs the same command after the build.
