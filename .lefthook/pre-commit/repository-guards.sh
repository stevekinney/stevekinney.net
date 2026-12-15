#!/bin/sh
set -e

# Collect staged files. REPOSITORY_GUARDS_STAGED_FILES replaces the list (newline separated) and
# REPOSITORY_GUARDS_DRY_RUN=1 prints which guards would run instead of running them; the tests in
# packages/scripts/repository-guards.test.ts use both.
STAGED_FILES="${REPOSITORY_GUARDS_STAGED_FILES-$(git diff --cached --name-only)}"
if [ -z "$STAGED_FILES" ]; then
  echo "No staged files; skipping repository guards."
  exit 0
fi

# The one place that says which staged paths each guard cares about (extended regular expressions).
# Content validation reads Markdown, TOML, the image manifest, the static files and experiment
# pages that links point at, and the code that collects, parses and validates them. Keep this in
# step with the inputs of content:validate in turbo.json. The image check compares referenced
# images with the manifest.
CONTENT_PATHS='\.(md|toml)$|^image-manifest\.json$|^packages/(scripts|utilities)/|^packages/markdown/src/|^applications/website/static/|^applications/website/src/routes/experiments/.*\+page\.svelte$'
IMAGE_PATHS='\.(md|avif|gif|jpe?g|png|svg|webp|mp4|webm|mov|mp3|pdf)$|^image-manifest\.json$'

staged_matches() {
  printf '%s\n' "$STAGED_FILES" | grep -Eq "$1"
}

if [ "${REPOSITORY_GUARDS_DRY_RUN-}" = "1" ]; then
  staged_matches "$IMAGE_PATHS" && echo "images: run" || echo "images: skip"
  staged_matches "$CONTENT_PATHS" && echo "content: run" || echo "content: skip"
  exit 0
fi

# Image files are git-ignored, so they are never staged. Compare every image the Markdown
# references with image-manifest.json instead: exit 0 is in step, 2 means a file on disk is new or
# changed and the sync can fix it, anything else is a broken reference only a person can fix.
# The check reads no credentials, so a checkout with no image files passes without wrangler.
check_images() {
  (cd packages/scripts && NODE_OPTIONS="--import tsx --disable-warning=ExperimentalWarning" node check-image-manifest.ts)
}

IMAGE_STATUS=0
if staged_matches "$IMAGE_PATHS"; then
  echo "Checking images against image-manifest.json..."
  check_images || IMAGE_STATUS=$?
else
  echo "No staged images, Markdown or manifest; skipping the image check."
fi
if [ "$IMAGE_STATUS" -eq 2 ]; then
  if ! git diff --quiet -- image-manifest.json; then
    echo "image-manifest.json has unstaged changes."
    echo "Stage or discard them before committing images."
    exit 1
  fi

  echo "New or modified images detected - syncing to the R2 image bucket (needs a wrangler login)..."
  bun images:sync
  git add image-manifest.json
  check_images
elif [ "$IMAGE_STATUS" -ne 0 ]; then
  exit "$IMAGE_STATUS"
fi

# Validate the generated-content contract whenever a commit touches what it reads, so route shape,
# frontmatter, slugs, assets, and image references stay coherent.
if staged_matches "$CONTENT_PATHS"; then
  echo "Validating content structure..."
  bun run content:validate
else
  echo "No staged content or content scripts; skipping content validation."
fi
