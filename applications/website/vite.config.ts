import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, searchForWorkspaceRoot, type PluginOption } from 'vite';
import { ViteToml } from 'vite-plugin-toml';

import { computeOpenGraphRenderDigest } from '../../packages/scripts/open-graph/render-digest.ts';
import {
  contentDevelopmentPaths,
  contentDevelopmentPlugins,
} from './plugins/vite/content-development-plugins.ts';
import { workspaceRootDefine } from './plugins/vite/workspace-root.ts';

const workspaceRoot = searchForWorkspaceRoot(process.cwd());

const plugins: PluginOption[] = [
  sveltekit(),
  workspaceRootDefine(workspaceRoot),
  ...contentDevelopmentPlugins({ workspaceRoot }),
  ViteToml(),
  tailwindcss(),
];

export default defineConfig({
  define: {
    // The same digest the image generator hashes with, so `<SEO>` can rebuild
    // each page's image hash for its `?v=` value without shipping the manifest.
    __OPEN_GRAPH_RENDER_DIGEST__: JSON.stringify(computeOpenGraphRenderDigest()),
  },
  plugins,

  server: {
    fs: {
      allow: [workspaceRoot, ...contentDevelopmentPaths(workspaceRoot).contentDirectories],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@sveltejs/kit/src/runtime/client/')) {
            return 'sveltekit-client';
          }

          if (id.includes('/node_modules/@sveltejs/kit/src/runtime/app/')) {
            return 'sveltekit-app';
          }

          if (id.includes('/node_modules/@sveltejs/kit/src/runtime/')) {
            return 'sveltekit-runtime';
          }

          if (id.includes('/node_modules/@sveltejs/kit/src/utils/')) {
            return 'sveltekit-utilities';
          }

          if (id.includes('/node_modules/svelte/src/internal/client/reactivity/')) {
            return 'svelte-reactivity';
          }

          if (id.includes('/node_modules/svelte/src/internal/client/dom/blocks/')) {
            return 'svelte-dom-blocks';
          }

          if (id.includes('/node_modules/svelte/src/internal/client/dom/elements/')) {
            return 'svelte-dom-elements';
          }

          if (id.includes('/node_modules/svelte/src/internal/client/dom/')) {
            return 'svelte-dom';
          }

          if (id.includes('/node_modules/svelte/src/internal/')) {
            return 'svelte-runtime';
          }
        },
      },
    },
    chunkSizeWarningLimit: 100,
  },
  worker: {
    format: 'es',
  },
  ssr: {
    noExternal: ['@lucide/svelte', '@icons-pack/svelte-simple-icons'],
  },
});
