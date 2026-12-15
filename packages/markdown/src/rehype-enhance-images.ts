import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';
import { escapesRoot } from '@stevekinney/utilities/path-containment';
import { h } from 'hastscript';
import type { Element, Root, Properties } from 'hast';
import type { Plugin } from 'unified';
import type { VFile } from 'vfile';

import { sourceFileName } from './source-file-name.ts';
import {
  avifSourceSet,
  createEmptyImageManifest,
  publishedImageUrl,
  parseImageManifest,
  type ImageManifest,
  type ImageManifestEntry,
} from '@stevekinney/utilities/image-manifest';

type Options = {
  manifestPath?: string;
  /** Directory that manifest keys are relative to. Defaults to two levels above the working directory. */
  repositoryRoot?: string;
  /** Directory that root-relative image URLs (`/photo.png`) resolve against. Defaults to `<cwd>/static`. */
  staticRoot?: string;
  sizes?: string;
  classes?: string[];
  firstImagePriority?: boolean;
  strictManifest?: boolean;
};

// ---------------------------------------------------------------------------
// Manifest loading (cached across files within a single build)
// ---------------------------------------------------------------------------

let cachedManifest: ImageManifest | null = null;
let cachedManifestPath: string | null = null;
type ManifestStamp = { mtimeMs: number; ctimeMs: number; size: number };
let cachedManifestStamp: ManifestStamp | null = null;

const loadManifest = (manifestPath: string, strictManifest: boolean): ImageManifest => {
  let stamp: ManifestStamp;
  try {
    const metadata = statSync(manifestPath);
    stamp = { mtimeMs: metadata.mtimeMs, ctimeMs: metadata.ctimeMs, size: metadata.size };
  } catch (error) {
    if (strictManifest) {
      throw new Error(
        `Image manifest is required at ${manifestPath}: ${(error as Error).message}`,
        {
          cause: error,
        },
      );
    }
    return createEmptyImageManifest();
  }

  if (
    cachedManifest &&
    cachedManifestPath === manifestPath &&
    cachedManifestStamp?.mtimeMs === stamp.mtimeMs &&
    cachedManifestStamp.ctimeMs === stamp.ctimeMs &&
    cachedManifestStamp.size === stamp.size
  ) {
    return cachedManifest;
  }

  try {
    const raw = readFileSync(manifestPath, 'utf8');
    const manifest = parseImageManifest(JSON.parse(raw));
    if (!manifest) throw new Error('manifest schema is invalid');
    cachedManifest = manifest;
    cachedManifestPath = manifestPath;
    cachedManifestStamp = stamp;
    return manifest;
  } catch (error) {
    if (strictManifest) {
      throw new Error(
        `Image manifest is required at ${manifestPath}: ${(error as Error).message}`,
        {
          cause: error,
        },
      );
    }

    return createEmptyImageManifest();
  }
};

// ---------------------------------------------------------------------------
// Path resolution
// ---------------------------------------------------------------------------

const resolveManifestKey = (
  markdownFile: string,
  imageUrl: string,
  repositoryRoot: string,
  staticRoot: string,
): string => {
  const resolved = imageUrl.startsWith('/')
    ? path.resolve(staticRoot, imageUrl.slice(1))
    : path.resolve(path.dirname(markdownFile), imageUrl);
  const relative = path.relative(repositoryRoot, resolved);

  // If the path escapes the repository root, it can't match a manifest key.
  if (escapesRoot(relative)) return '';

  return relative.split(path.sep).join('/');
};

// ---------------------------------------------------------------------------
// URL utilities
// ---------------------------------------------------------------------------

const stripQueryHash = (url: string): string => url.split(/[?#]/)[0];

const getExtension = (url: string): string => {
  const clean = stripQueryHash(url);
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot + 1).toLowerCase();
};

const isExternalUrl = (value: string): boolean => {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(value)) return true;
  return /^(data|blob|mailto|tel|javascript):/i.test(value);
};

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

// ---------------------------------------------------------------------------
// Attribute text
// ---------------------------------------------------------------------------

// mdsvex writes attribute values into Svelte source without escaping them, so
// an author-written `"` ends the attribute early and `{`, `}`, or a backtick can
// open a Svelte expression or template literal. Encode them as entities, which
// Svelte decodes back to the original characters. `&` is deliberately left
// alone: mdsvex does not encode it either, so encoding it here would double-encode
// any entity that is already in the text.
const escapeAttributeText = (value: string): string =>
  value
    .replace(/"/g, '&quot;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .replace(/`/g, '&#96;');

// `alt` and `title` are the only image attributes whose text comes from the
// author. Escape them on every <img> the plugin sees, before any early return,
// so images that skip the manifest (external, unmanifested, static attachments)
// get the same treatment as enhanced ones.
const escapeImageText = (node: Element): void => {
  if (!node.properties) return;
  for (const name of ['alt', 'title'] as const) {
    const value = node.properties[name];
    if (typeof value === 'string') node.properties[name] = escapeAttributeText(value);
  }
};

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

const defaultClasses = ['max-w-full'];

const rehypeEnhanceImages: Plugin<[Options?], Root> = (options = {}) => {
  const repositoryRoot = path.resolve(
    options.repositoryRoot ?? path.join(process.cwd(), '..', '..'),
  );
  const staticRoot = path.resolve(options.staticRoot ?? path.join(process.cwd(), 'static'));
  const manifestPath = options.manifestPath ?? path.join(repositoryRoot, 'image-manifest.json');
  const defaultSizes = options.sizes ?? '(min-width: 1280px) 800px, (min-width: 768px) 80vw, 100vw';
  const imageClasses = options.classes ?? defaultClasses;
  const firstImagePriority = options.firstImagePriority ?? false;
  const strictManifest = options.strictManifest ?? false;

  return function transformer(tree: Root, file: VFile): void {
    const manifest = loadManifest(manifestPath, strictManifest);
    const filename = sourceFileName(file);
    if (!filename) return;

    let imageIndex = 0;

    visit(tree, 'element', (node: Element, index, parent) => {
      if (node.tagName !== 'img') return;
      escapeImageText(node);
      if (!parent || index === undefined) return;

      // Skip images already inside a <picture>
      if (parent.type === 'element' && (parent as Element).tagName === 'picture') {
        return;
      }

      const src = String(node.properties?.src ?? '');
      if (!src || isExternalUrl(src)) return;

      // Static attachments are already published at their public URL and do not
      // need an image-manifest entry. The marker is removed before output.
      if (node.properties?.dataObsidianPublicAttachment !== undefined) {
        delete node.properties.dataObsidianPublicAttachment;
        return;
      }

      // Strip the query and fragment before decoding so encoded reserved characters such as %23 survive.
      let url = safeDecode(stripQueryHash(src));
      if (url.startsWith('assets/')) url = `./${url}`;
      const urlForMatch = url;

      const key = resolveManifestKey(filename, urlForMatch, repositoryRoot, staticRoot);
      const entry = manifest.images[key];
      if (!entry) {
        if (strictManifest) {
          throw new Error(
            `Missing image manifest entry for '${urlForMatch}' in '${filename}' (resolved key: '${key}').`,
          );
        }

        // Unmanifested image: rewrite relative src to a repository-rooted absolute path
        // so the dev asset middleware serves it regardless of the
        // current page URL. Without this, `<img src="assets/foo.png">` on a page
        // like /courses/<slug> resolves to /courses/assets/foo.png — wrong.
        // In production the manifest is authoritative, so this branch is a no-op.
        if (key && !src.startsWith('/') && !isExternalUrl(src)) {
          node.properties = { ...(node.properties ?? {}), src: `/${key}` };
        }
        return;
      }

      const isFirstImage = imageIndex === 0 && firstImagePriority;
      imageIndex++;

      const extension = getExtension(urlForMatch);

      let replacement: Element;

      if (entry.videoMimeType) {
        replacement = buildVideo(node, key, entry, imageClasses);
      } else if (entry.avif.length > 0) {
        replacement = buildPicture(node, key, entry, defaultSizes, imageClasses, isFirstImage);
      } else {
        const isPassthrough = extension === 'svg' || extension === 'gif';
        replacement = buildImage(node, key, entry, imageClasses, isFirstImage, isPassthrough);
      }

      parent.children.splice(index, 1, replacement);
    });
  };
};

export default rehypeEnhanceImages;

// ---------------------------------------------------------------------------
// Element builders
// ---------------------------------------------------------------------------

const mergeClasses = (existing: unknown, additional: string[]): string => {
  const parts: string[] = [];
  if (typeof existing === 'string' && existing.trim()) {
    parts.push(existing.trim());
  } else if (Array.isArray(existing)) {
    parts.push(...existing.map(String).filter(Boolean));
  }
  parts.push(...additional);
  return parts.join(' ');
};

const loadingProps = (isFirstImage: boolean, node: Element): Properties => {
  const hasPriority =
    isFirstImage ||
    node.properties?.['data-priority'] !== undefined ||
    node.properties?.fetchpriority !== undefined;

  const props: Properties = {};

  // Preserve explicit values; only add defaults when absent
  props.loading = node.properties?.loading ?? (hasPriority ? 'eager' : 'lazy');
  props.decoding = node.properties?.decoding ?? (hasPriority ? 'auto' : 'async');

  if (node.properties?.fetchpriority) {
    props.fetchpriority = node.properties.fetchpriority;
  } else if (isFirstImage) {
    props.fetchpriority = 'high';
  }

  return props;
};

const preservedProperties = (node: Element): Properties => {
  const skip = new Set([
    'src',
    'srcset',
    'srcSet',
    'sizes',
    'class',
    'className',
    'loading',
    'decoding',
    'fetchpriority',
    'data-priority',
    'alt',
  ]);

  const props: Properties = {};
  for (const [key, value] of Object.entries(node.properties ?? {})) {
    if (!skip.has(key)) {
      props[key] = value;
    }
  }
  return props;
};

const buildImage = (
  node: Element,
  sourcePath: string,
  entry: ImageManifestEntry,
  classes: string[],
  isFirstImage: boolean,
  isPassthrough: boolean,
): Element => {
  const props: Properties = {
    src: publishedImageUrl(sourcePath, entry),
    alt: node.properties?.alt ?? '',
    class: mergeClasses(node.properties?.className, classes),
    ...loadingProps(isFirstImage, node),
    ...preservedProperties(node),
  };

  if (!isPassthrough && entry.width && entry.height) {
    // Preserve the intrinsic ratio when the author supplies only one dimension.
    if (!node.properties?.width && !node.properties?.height) {
      props.width = entry.width;
      props.height = entry.height;
    }
  }

  return h('img', props);
};

const buildPicture = (
  node: Element,
  sourcePath: string,
  entry: ImageManifestEntry,
  defaultSizes: string,
  classes: string[],
  isFirstImage: boolean,
): Element => {
  const avifSrcset = avifSourceSet(sourcePath, entry);
  const sizes = String(node.properties?.sizes ?? defaultSizes);

  const imgProps: Properties = {
    src: publishedImageUrl(sourcePath, entry),
    alt: node.properties?.alt ?? '',
    class: mergeClasses(node.properties?.className, classes),
    ...loadingProps(isFirstImage, node),
    ...preservedProperties(node),
  };

  if (entry.width && entry.height) {
    // Preserve the intrinsic ratio when the author supplies only one dimension.
    if (!node.properties?.width && !node.properties?.height) {
      imgProps.width = entry.width;
      imgProps.height = entry.height;
    }
  }

  if (entry.lqip) {
    const lqipStyle = `background-size:cover;background-image:url(${entry.lqip})`;
    const existing = typeof imgProps.style === 'string' ? imgProps.style : '';
    imgProps.style = existing ? `${existing};${lqipStyle}` : lqipStyle;
  }

  return h('picture', [
    h('source', { type: 'image/avif', srcset: avifSrcset, sizes }),
    h('img', imgProps),
  ]);
};

const buildVideo = (
  node: Element,
  sourcePath: string,
  entry: ImageManifestEntry,
  classes: string[],
): Element => {
  const videoProps: Properties = {
    class: mergeClasses(node.properties?.className, classes),
  };

  videoProps.controls = Object.prototype.hasOwnProperty.call(node.properties ?? {}, 'controls')
    ? node.properties?.controls
    : true;

  // Preserve non-image attributes
  const skip = new Set([
    'src',
    'srcset',
    'srcSet',
    'sizes',
    'alt',
    'class',
    'className',
    'controls',
  ]);
  for (const [key, value] of Object.entries(node.properties ?? {})) {
    if (!skip.has(key)) {
      videoProps[key] = value;
    }
  }

  const sourceProps: Properties = { src: publishedImageUrl(sourcePath, entry) };
  if (entry.videoMimeType) {
    sourceProps.type = entry.videoMimeType;
  }

  return h('video', videoProps, [h('source', sourceProps)]);
};
