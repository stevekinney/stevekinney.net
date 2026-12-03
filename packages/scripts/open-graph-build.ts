#!/usr/bin/env bun
import { readFile } from 'node:fs/promises';

import type { GeneratedContent } from '@stevekinney/utilities/content-types';

import {
  generatedContentDataPath,
  generatedOpenGraphDirectory,
  websiteRoot,
} from './content-paths.ts';
import { generateOpenGraphImages } from './open-graph/generate.ts';
import {
  computeOpenGraphRenderDigest,
  openGraphRenderSettings,
} from './open-graph/render-digest.ts';
import { createOpenGraphRenderer } from './open-graph/render.ts';
import { collectOpenGraphRoutes } from './open-graph/routes.ts';

const startedAt = performance.now();
const content = JSON.parse(await readFile(generatedContentDataPath, 'utf8')) as GeneratedContent;

const metrics = await generateOpenGraphImages({
  routes: await collectOpenGraphRoutes(content, websiteRoot),
  renderDigest: computeOpenGraphRenderDigest(),
  outputDirectory: generatedOpenGraphDirectory,
  extension: openGraphRenderSettings.extension,
  render: createOpenGraphRenderer(),
});

const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
console.log(
  `Open Graph images: ${metrics.routes} routes, ${metrics.images} images, ${metrics.rendered} rendered, ${metrics.pruned} pruned in ${seconds}s.`,
);
process.exit(0);
