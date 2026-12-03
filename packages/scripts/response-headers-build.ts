#!/usr/bin/env bun
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  extensionlessContentTypes,
  renderHeadersFile,
} from '@stevekinney/utilities/response-headers';

import { directoryExists, websiteBuildRoot } from './content-paths.ts';

/** Cloudflare reads these from the assets directory and never serves them. */
const hostConfigurationFiles = new Set(['/_headers', '/_redirects']);

/** URL paths of the files Cloudflare would serve without a Content-Type. */
export const findExtensionlessFiles = async (buildRoot: string): Promise<string[]> => {
  const entries = await readdir(buildRoot, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && path.extname(entry.name) === '')
    .map(
      (entry) =>
        `/${path.relative(buildRoot, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`,
    )
    .filter((pathname) => !hostConfigurationFiles.has(pathname))
    .sort();
};

export const writeResponseHeaders = async (buildRoot = websiteBuildRoot): Promise<void> => {
  if (!(await directoryExists(buildRoot))) {
    throw new Error(`Static adapter output is missing at ${buildRoot}.`);
  }

  const untyped = (await findExtensionlessFiles(buildRoot)).filter(
    (pathname) => !(pathname in extensionlessContentTypes),
  );
  if (untyped.length > 0) {
    throw new Error(
      `These files have no extension and would be served without a Content-Type: ${untyped.join(', ')}. Add them to extensionlessContentTypes in packages/utilities/response-headers.ts.`,
    );
  }

  await writeFile(path.join(buildRoot, '_headers'), renderHeadersFile());
};

if (import.meta.main) {
  try {
    await writeResponseHeaders();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
