#!/bin/sh
set -e

# Collect staged files
STAGED_FILES="$(git diff --cached --name-only)"
if [ -z "$STAGED_FILES" ]; then
  echo "No staged files; skipping repository guards."
  exit 0
fi

# Image files are git-ignored, so they are never staged. Compare every image the Markdown
# references with image-manifest.json instead: exit 0 is in step, 2 means a file on disk is new or
# changed and the sync can fix it, anything else is a broken reference only a person can fix.
# The check reads no credentials, so a checkout with no image files passes without wrangler.
check_images() {
  (cd packages/scripts && NODE_OPTIONS="--import tsx --disable-warning=ExperimentalWarning" node check-image-manifest.ts)
}

echo "Checking images against image-manifest.json..."
IMAGE_STATUS=0
check_images || IMAGE_STATUS=$?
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

# Validate the generated-content contract on every commit so route shape,
# frontmatter, slugs, assets, and image references stay coherent regardless
# of which files were staged.
echo "Validating content structure..."
bun run content:validate
