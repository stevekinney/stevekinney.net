# Course figures

The sources and tools for the explanatory figures in the courses. Each figure is a small XML file that a builder turns into an SVG in the look of the Agentic Engineering Playbook slide deck. The SVGs themselves are not in git, like every other content image: they live in the image bucket, and `image-manifest.json` records each one by hash.

This folder exists so a figure can be corrected. Without the source, changing one label means redrawing the figure by hand.

## What is here

- `sources/<course>/<id>.figure.xml`: one source per figure. It builds `courses/<course>/assets/<id>.svg`, which is also the figure's key in `image-manifest.json`. The file name is the figure's id.
- `build-figure.py`: the builder. It reads one source and writes one SVG.
- `check-figures.ts` and `analyze-figure.ts`: the layout checker. It renders a built figure in headless Chromium and reports text that overflows, overlaps or loses contrast, arrows that cross text, and colors outside the palette.
- `figures.ts`: the command behind the three `figures:*` scripts in the root `package.json`.
- `style-guide.md`: how to draw a figure, and the source format.
- `examples/kitchen-sink.figure.xml`: a test sheet that uses every macro of the format. It is not a course figure.

## Requirements

The tools run on macOS only. The builder wraps lines by measuring text in the system's Helvetica Neue, Arial and Georgia, so on a machine without those fonts it stops with an error instead of producing a figure that differs.

- [uv](https://docs.astral.sh/uv/) runs the builder. The builder names its own dependency, [Pillow](https://pillow.readthedocs.io/) 13.0.0, in a comment block at the top of the file, and `uv` installs it the first time. There is nothing to set up.
- Node 24 runs the checker, and [Playwright](https://playwright.dev/) needs its Chromium: `bunx playwright install chromium`.

## Commands

Run these from the repository root. A figure is named by its id, the source's file name without `.figure.xml`.

```bash
bun run figures:check delivery-loop-one-pass
```

Builds a draft into `tmp/figures/` and checks its layout. Beside the draft it writes a PNG at twice the size and a report. It prints `PASS`, `PASS with warnings` or `FAIL` with each finding, and never touches the published file. It also takes a path to any source, which is how to see the test sheet: `bun run figures:check packages/scripts/figures/examples/kitchen-sink.figure.xml`.

```bash
bun run figures:build delivery-loop-one-pass
```

Writes the SVG to `courses/<course>/assets/`, where the lesson links to it, and prints the Markdown image line with the figure's description as its alt text.

```bash
bun run figures:verify
```

Rebuilds every source into `tmp/figures/` and checks that each one has an entry in `image-manifest.json` with the hash of the rebuilt file, that a lesson shows it, and that its description is the alt text of the lesson's image line (the four problems it reports are listed under "What verification covers"). Pass ids to verify only those figures. It takes about ten seconds for all of them.

## Changing a figure

1. Edit the source, following `style-guide.md`.
2. Run `bun run figures:check <id>` and open `tmp/figures/<id>.png`. Repeat until the checker passes and the picture reads well.
3. Run `bun run figures:build <id>`.
4. If the `<alt>` changed, replace the image line in the lesson with the one the build printed.
5. Run `bun images:sync`, which uploads the new file and rewrites `image-manifest.json`.
6. Commit the source, the manifest and the lesson together.

The pre-commit hook does step 5 when it finds an image on disk that differs from the manifest. That is also why `figures:check` and `figures:verify` write to `tmp/` only: a built file in `courses/` that differs from the published one is uploaded by the next commit, whatever that commit is about.

A new figure works the same way: add its source under `sources/<course>/` and add its image line to the lesson before committing.

## What verification covers

`figures:verify` proves that a source still rebuilds its published file, byte for byte. It reports four kinds of problem: a rebuilt file whose hash differs from the manifest's, a figure with no entry in `image-manifest.json`, a figure no lesson shows, and a lesson alt text that differs from the source's `<alt>`. A differing hash means the source or the builder changed and the figure was not published again, or the machine's fonts or Pillow measure text differently from the ones that built the published file. The published figures were built with Pillow 13.0.0 on macOS 27.2.

Nothing in continuous integration runs these tools, because its Linux runners have none of the fonts. Lint and formatting cover the TypeScript and Markdown here, and nothing checks the Python or the sources until someone runs a command. No published figure uses the `terminal` element, which only the test sheet exercises, or the `chevron`, `dark` and `plain` backgrounds, which nothing here exercises.
