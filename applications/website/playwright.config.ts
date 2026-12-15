import type { PlaywrightTestConfig } from '@playwright/test';

import { checkoutPorts } from '../../packages/scripts/worktree/ports.ts';

// The main checkout and CI keep 4445; a linked worktree gets its own preview and inspector ports,
// so two checkouts' suites never share a server.
const ports = checkoutPorts(import.meta.dirname);
const defaultHost = '127.0.0.1';
const defaultPort = ports.preview;
const inspectorArgument =
  ports.inspector === undefined ? '' : ` --inspector-port ${ports.inspector}`;
const port = Number(process.env.PLAYWRIGHT_PORT ?? defaultPort);
const rawBaseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://${defaultHost}:${port}`;
const previewUrl = new URL(rawBaseURL);
const previewHost = previewUrl.hostname || defaultHost;
// A local URL without a port means the preview server's port. A deployed site is reached on its
// scheme's own port, so appending the preview port there would point every test at a closed one.
const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(previewHost);
const previewPort = Number(previewUrl.port || port);
previewUrl.hostname = previewHost;
if (!previewUrl.port && isLocalHost) {
  previewUrl.port = String(previewPort);
}
const resolvedBaseURL = previewUrl.toString();
const useWebServer = process.env.PLAYWRIGHT_WEB_SERVER !== '0';
const browserChannel = process.env.PLAYWRIGHT_BROWSER_CHANNEL;
const videoMode = browserChannel ? 'off' : 'retain-on-failure';

const config: PlaywrightTestConfig = {
  webServer: useWebServer
    ? {
        command: `bun run preview -- --ip ${previewHost} --port ${previewPort}${inspectorArgument}`,
        url: resolvedBaseURL,
        timeout: 240000,
        reuseExistingServer: false,
      }
    : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  testDir: 'tests',
  testMatch: /(.+\.)?(test|spec)\.[jt]s/,
  use: {
    baseURL: resolvedBaseURL,
    ...(browserChannel ? { channel: browserChannel } : {}),
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: videoMode,
  },
};

export default config;
