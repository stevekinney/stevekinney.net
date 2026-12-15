import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const openGraphDirectory = path.dirname(fileURLToPath(import.meta.url));
const websiteRoot = path.resolve(openGraphDirectory, '..', '..', '..', 'applications', 'website');
const utilitiesRoot = path.resolve(openGraphDirectory, '..', '..', 'utilities');
const require = createRequire(import.meta.url);

/** Pixel dimensions and encoder settings shared by every Open Graph image. */
export const openGraphRenderSettings = {
  width: 1200,
  height: 630,
  format: 'jpeg',
  extension: 'jpg',
  contentType: 'image/jpeg',
  quality: 90,
  chromaSubsampling: '4:4:4',
} as const;

/** The fonts satori lays text out with, read from the website's static directory. */
export const openGraphFonts = [
  { name: 'Fira Sans', weight: 300, style: 'normal', file: 'fira-sans-300-normal.woff' },
  { name: 'Fira Sans', weight: 500, style: 'normal', file: 'fira-sans-500-normal.woff' },
  { name: 'League Gothic', weight: 500, style: 'normal', file: 'league-gothic-400-normal.woff' },
] as const;

export const getOpenGraphFontPath = (file: string): string =>
  path.join(websiteRoot, 'static', 'fonts', file);

/**
 * Every source file whose text decides what an image looks like: the template,
 * the site metadata it prints in the footer, and the renderer that rasterizes
 * and encodes it.
 */
const defaultSourcePaths = [
  path.join(openGraphDirectory, 'template.ts'),
  path.join(openGraphDirectory, 'render.ts'),
  path.join(utilitiesRoot, 'metadata.ts'),
];

const rendererPackages = ['satori', 'sharp'];

/**
 * Finds a package's version by walking up from its entry point. Asking for
 * `<package>/package.json` directly fails under Node for packages, such as
 * sharp, whose `exports` map does not list it.
 */
const readPackageVersion = (packageName: string): string => {
  let directory = path.dirname(require.resolve(packageName));

  while (directory !== path.dirname(directory)) {
    const manifestPath = path.join(directory, 'package.json');
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        name?: string;
        version?: string;
      };
      if (manifest.name === packageName && manifest.version) return manifest.version;
    }
    directory = path.dirname(directory);
  }

  throw new Error(`Could not find the installed version of '${packageName}'.`);
};

export type OpenGraphRenderDigestOptions = {
  sourcePaths?: readonly string[];
  fontPaths?: readonly string[];
  settings?: Record<string, unknown>;
  rendererVersions?: Record<string, string>;
};

/**
 * Digest of everything that every Open Graph image shares. A change to the
 * template, a font file, the encoder settings, or the rendering libraries
 * changes this digest, and with it the hash of every image, so nothing has to
 * be bumped by hand to invalidate the cache.
 *
 * It is synchronous because `vite.config.ts` calls it to hand the same digest
 * to `<SEO>`, which builds each page's `?v=` value from it.
 */
export const computeOpenGraphRenderDigest = (
  options: OpenGraphRenderDigestOptions = {},
): string => {
  const sourcePaths = options.sourcePaths ?? defaultSourcePaths;
  const fontPaths =
    options.fontPaths ?? openGraphFonts.map((font) => getOpenGraphFontPath(font.file));
  const settings = options.settings ?? { ...openGraphRenderSettings, fonts: openGraphFonts };
  const rendererVersions =
    options.rendererVersions ??
    Object.fromEntries(rendererPackages.map((name) => [name, readPackageVersion(name)]));

  const digest = createHash('sha256');
  const update = (label: string, contents: string | Uint8Array): void => {
    const bytes = Buffer.from(contents);
    digest.update(`${label}\0${bytes.byteLength}\0`);
    digest.update(bytes);
  };

  sourcePaths.forEach((sourcePath, index) => update(`source:${index}`, readFileSync(sourcePath)));
  fontPaths.forEach((fontPath, index) => update(`font:${index}`, readFileSync(fontPath)));
  update('settings', JSON.stringify(settings));
  update('renderers', JSON.stringify(rendererVersions));

  return digest.digest('hex').slice(0, 16);
};
