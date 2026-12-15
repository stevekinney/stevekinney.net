import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, searchForWorkspaceRoot, type PluginOption } from 'vite';
import { ViteToml } from 'vite-plugin-toml';

import { computeOpenGraphRenderDigest } from '../../packages/scripts/open-graph/render-digest.ts';
import { checkoutPorts, developmentPort } from '../../packages/scripts/worktree/ports.ts';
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
    // The main checkout keeps 4444, a linked worktree gets its own port, and a launcher's `PORT`
    // wins over both. A taken port is an error, never a silent move to the next one, which could be
    // another checkout's. The host is pinned because `localhost` binds IPv6 on macOS, where a
    // second server on the same port as an IPv4 one starts without complaint.
    host: '127.0.0.1',
    port: developmentPort(checkoutPorts(workspaceRoot)),
    strictPort: true,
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
