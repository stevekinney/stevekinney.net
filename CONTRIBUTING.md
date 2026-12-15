# Contributing

## Setup

- Install Bun 1.3.2 and Node 24.x.
- Run `bun install`.

## Development

- `bun dev` (default at `http://127.0.0.1:4444`; a linked worktree gets its own port, see `packages/scripts/worktree/README.md`)
- `bun dev --open` to launch a browser tab

## Fast checks (local)

- `bun run lint`
- `bun run check`
- `bun run test:unit`
- `bun run content:validate`
- `bun run content:check [paths...]`

## Full checks (CI parity)

- `bun run lint`
- `bun run check`
- `bun run test:unit`
- `bun run test:integration` (builds first, then runs Playwright)
- `bun run content:validate`

## Integration tests (reuse a running server)

If you already have a preview server running, you can skip the build step. The preview is `wrangler dev` serving the static build, so it takes wrangler's flags:

```bash
bun run build
bun run preview -- --ip 127.0.0.1 --port 4445
bun run test:integration:dev
```

Set `PLAYWRIGHT_BASE_URL` or `PLAYWRIGHT_PORT` if you use a different host/port. In a linked worktree the tests look for the preview on that worktree's own port, not 4445; start it there, or set `PLAYWRIGHT_PORT=4445`. `packages/scripts/worktree/README.md` lists the ports.

## Content authoring

Content lives in `writing/` and `courses/`. A writing post and a course landing page use `title`, `description`, and `date` frontmatter. Course lessons use `title` and `description` and have no publication date. Keep descriptions nonempty, plain text, unique across writing and courses, and at or below 160 Unicode codepoints. Titles and descriptions are entered by the author; `modified` is computed from semantic Git changes and is not hand-authored. The root commands pass Turbo the newest commit that touched Markdown or TOML as `CONTENT_GIT_REVISION`, which that computation reads. The 160-character description limit is our editorial rule; [Google specifies no fixed maximum](https://developers.google.com/search/docs/appearance/snippet). Titles over 60 Unicode code points receive advisory guidance.

The supported metadata commands are:

- `bun run content:check [paths...]` checks the selected files, or the whole corpus when no paths are supplied.
- `bun run content:fix [paths...]` repairs safe metadata normalization for the selected files, or the whole corpus by default. It does not invent editorial title or description text.
- `bun run content:validate` validates the complete content graph, including generated routes and indexes.

Obsidian’s Templates command offers Writing Post, Course Landing, and Course Lesson templates. Fill in the title and description explicitly; date-bearing templates insert a quoted date. The Properties interface uses the shared property types in this repository.

The pre-commit hook repairs staged content and validates it, including course READMEs. CI checks without editing files and reports `bun run content:fix` when repairable drift remains. Missing descriptions and prose that needs rewriting require editorial input; repairs never truncate descriptions. Missing titles can be recovered only from an unambiguous navigation title or leading H1, and missing publication dates require an initial Git addition or an authored value.

Modification dates reflect committed changes to document bodies and retained metadata. Course dates also include navigation and lesson additions or removals. Dirty tracked files retain their committed timestamps. Untracked writing and course pages temporarily use their authored publication date; untracked lessons have no modification date. Full Git history is required. GitHub Actions checks out full history, and the root commands refuse to run in a shallow clone.

Run `bun run content:check` while drafting. Run `bun run content:validate` before submitting changes that affect content structure or links.

## Images

Content images, videos, audio and PDFs are not in git. Their files live beside the Markdown that references them (`assets/` next to the note, so Obsidian previews them), but `.gitignore` excludes them under `courses/`, `writing/` and `projects/`. The R2 bucket `stevekinney-net-assets` is their home, and `image-manifest.json` records each one. A fresh clone has no image files and builds without them. To get them:

```bash
bun images:pull
```

It downloads every file to the path the manifest lists, needs no credential, and never overwrites a file. Pass paths to pull part of the tree (`bun images:pull courses/figma`). Run it after pulling a commit that removed the files from git, and before moving or renaming Markdown whose images you do not have.

After adding or changing an image, run:

```bash
bun images:sync
```

It uploads each image's source file with `wrangler` (then asks the image host Worker in `applications/images` to render and store each smaller size the site links to) and rewrites `image-manifest.json`, which you commit. Uploading needs a `bunx wrangler login` session, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` with R2 write access; without either the script stops with instructions. `--dry-run` reports what would change. Nothing deletes an object from the bucket.

The pre-commit hook does this for you. Image files are never staged, so whenever a commit stages Markdown, an image file or the manifest it compares the images the Markdown references with the manifest; when a file on disk is new or changed it runs the sync and stages `image-manifest.json`. A reference to an image that is neither on disk nor in the manifest fails the commit. A file nothing references is never uploaded and exists only on your machine.

The manifest stores no URLs. The image host is one constant, `IMAGE_HOST` in `packages/utilities/image-manifest.ts`, and every published URL is derived from it. `bun run images:check` verifies the manifest without touching the network, and `bun images:verify` downloads every source and checks its hash.

The drawn figures in the courses are SVG files built from small XML sources in `packages/scripts/figures/`. To change one, edit its source and rebuild it instead of editing the SVG; `packages/scripts/figures/README.md` has the commands. The tools run only on macOS and need [uv](https://docs.astral.sh/uv/).

## Deploying

The site is fully static: `@sveltejs/adapter-static` prerenders every route into `applications/website/build`, and Cloudflare serves that directory as Workers static assets. There is no server code in production. `applications/website/wrangler.jsonc` is the whole host configuration.

- `bun run preview` serves the build with `wrangler dev`, applying the same asset rules as production.
- `bun run deploy` builds and runs `wrangler deploy` for the Worker `website`.
- Pushes to `main` deploy from the `deploy` job in `.github/workflows/ci.yml`. It uploads the artifact the build job produced, runs only after the integration tests pass, and never runs for a pull request. It needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and skips with a notice when either is missing.

Two files in the build tell Cloudflare how to serve it. `_headers` is generated at the end of every build from `packages/utilities/response-headers.ts`; change the policy there, never the file. `_redirects` is hand-written in `applications/website/static/_redirects`.

Open Graph images are rendered at build time, one JPEG per page, into `applications/website/.generated/open-graph/`. Each file is named by a hash of the page's title and description and of everything that affects rendering, so an image is rendered only when its file is missing. CI keeps that directory between runs with `actions/cache`.

## Running individual tests

- **Website unit tests (Vitest):** `bunx vitest run src/path/to/file.test.ts` from `applications/website/`
- **Scripts unit tests (bun:test):** `cd packages/scripts && bun test content-repository.test.ts`
- **Integration tests (Playwright):** start a preview server first, then `PLAYWRIGHT_WEB_SERVER=0 bunx playwright test tests/file.spec.ts` from `applications/website/`

## Cleaning

`bun run clean` removes build artifacts and caches.
