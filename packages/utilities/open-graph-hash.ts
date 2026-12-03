/**
 * The inputs that differ from one page's Open Graph image to the next. Each
 * page hands these to `<SEO>`, and the image generator reads the same values
 * from the generated content data.
 */
export type OpenGraphPageInput = {
  title: string;
  description?: string | null;
};

const hashWithSeed = (input: string, seed: number): number => {
  let hash = seed;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return hash >>> 0;
};

const toHex = (value: number): string => value.toString(16).padStart(8, '0');

/**
 * Names one rendered Open Graph image. The render digest covers everything
 * every image shares (the template source, the font files, the renderer and its
 * settings), so the result changes exactly when the pixels can.
 *
 * It runs in the browser as well as in the generator, so it is synchronous and
 * avoids `node:crypto`. Sixty-four bits is not collision-proof; the generator
 * refuses to build if two different inputs ever share a hash.
 */
export const buildOpenGraphHash = (
  renderDigest: string,
  { title, description }: OpenGraphPageInput,
): string => {
  const input = JSON.stringify([renderDigest, title, description ?? '']);

  return `${toHex(hashWithSeed(input, 0x811c9dc5))}${toHex(hashWithSeed(input, 0x9747b28c))}`;
};

/** The published path of a route's image, such as `/writing/open-graph.jpg`. */
export const getOpenGraphImagePath = (routePath: string): string =>
  routePath === '/' ? '/open-graph.jpg' : `${routePath}/open-graph.jpg`;
