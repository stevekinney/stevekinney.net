type TemplateNode = import('svelte/types/compiler/interfaces').TemplateNode;
type Style = import('svelte/types/compiler/interfaces').Style;
type Script = import('svelte/types/compiler/interfaces').Script;
type Ast = import('svelte/types/compiler/interfaces').Ast;
type BaseNode = import('svelte/types/compiler/interfaces').BaseNode;
type ElementNode = import('svelte/types/compiler/interfaces').Element;

declare module '*.md' {
  export default import('svelte').Component;
  export const metadata: Record<string, unknown>;
}

declare module 'svelte/compiler' {
  export function parse(source: string): Ast;
  export function walk<T extends TemplateNode | Style | Script, N extends BaseNode>(
    ast: T,
    visitor: { enter?: (node: N) => void; leave?: (node: N) => void },
  ): void;
}

declare module '*.toml' {
  const value: Record<string, unknown>;
  export default value;
}

declare module 'rehype-unwrap-images' {
  export default import('unified').Plugin;
}

declare module 'rehype-slug' {
  export default import('unified').Plugin;
}

declare module 'sharp' {
  const sharp: typeof import('sharp/lib');
  export = sharp;
}

/** Injected at build time by Vite define — the content-enhancements bundle build hash for cache busting. */
declare const __CONTENT_ENHANCEMENTS_BUILD_HASH__: string;
/** Injected at build time by Vite define — digest of the Open Graph template, fonts, and renderer. */
declare const __OPEN_GRAPH_RENDER_DIGEST__: string;
/** Injected at build time by Vite define — the Cloudflare Web Analytics site token, or '' when unset. */
declare const __CLOUDFLARE_ANALYTICS_TOKEN__: string;
/** Only defined by the dev server. Read it behind `import.meta.env.DEV`. */
declare const __WORKSPACE_ROOT__: string;
