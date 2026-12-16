import { readFile } from 'node:fs/promises';

import satori from 'satori';
import type { SharpConstructor } from 'sharp';

import type { OpenGraphPageInput } from '@stevekinney/utilities/open-graph-hash';

import { getOpenGraphFontPath, openGraphFonts, openGraphRenderSettings } from './render-digest.ts';
import { OpenGraphImage } from './template.ts';

export type OpenGraphRenderer = (input: OpenGraphPageInput) => Promise<Uint8Array>;

type SatoriFont = {
  name: string;
  weight: 300 | 500;
  style: 'normal';
  data: Buffer;
};

/**
 * Builds the renderer the generator uses: satori lays the template out as SVG,
 * and sharp rasterizes and encodes it. The fonts and sharp are loaded once and
 * only when the first image is rendered, so a run that finds every image
 * already cached never touches either.
 */
export const createOpenGraphRenderer = (): OpenGraphRenderer => {
  let fontsPromise: Promise<SatoriFont[]> | undefined;
  let sharpPromise: Promise<SharpConstructor> | undefined;

  const loadFonts = (): Promise<SatoriFont[]> => {
    fontsPromise ??= Promise.all(
      openGraphFonts.map(async ({ name, weight, style, file }) => ({
        name,
        weight,
        style,
        data: await readFile(getOpenGraphFontPath(file)),
      })),
    );
    return fontsPromise;
  };

  const loadSharp = (): Promise<SharpConstructor> => {
    sharpPromise ??= import('sharp').then((module) => module.default);
    return sharpPromise;
  };

  return async (input) => {
    const { width, height, quality, chromaSubsampling } = openGraphRenderSettings;
    const [fonts, sharp] = await Promise.all([loadFonts(), loadSharp()]);

    const svg = await satori(OpenGraphImage(input) as Parameters<typeof satori>[0], {
      width,
      height,
      fonts,
    });

    // Satori turns all text into `<path>` elements using the fonts above, so the
    // rasterizer needs no fonts of its own. Full chroma resolution keeps the
    // white-on-black text edges from smearing the way 4:2:0 JPEG would.
    return sharp(Buffer.from(svg))
      .resize(width, height)
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, chromaSubsampling, mozjpeg: true })
      .toBuffer();
  };
};
