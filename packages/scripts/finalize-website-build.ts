#!/usr/bin/env bun
import { writeMissingTwins } from './agent-text-build.ts';
import { websiteBuildRoot } from './content-paths.ts';
import { writeResponseHeaders } from './response-headers-build.ts';
import { syncGeneratedAssets } from './sync-generated-browser-assets.ts';

/**
 * The steps that run after the Vite build, in order: copy the enhancement bundle into the static
 * output, write a Markdown twin for every page prerendering left without one, then write
 * `_headers`, which scans the output and so must see every file the earlier steps added.
 */
export const finalizeWebsiteBuild = async (buildRoot = websiteBuildRoot): Promise<void> => {
  await syncGeneratedAssets(undefined, buildRoot);
  await writeMissingTwins(buildRoot);
  await writeResponseHeaders(buildRoot);
};

if (import.meta.main) {
  try {
    await finalizeWebsiteBuild();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
