---
title: Portless
description: 'Run two React Router development servers side by side and give each worktree a stable browser URL.'
---

If one agent is working on quick capture and another is fixing review, both need to open the app. [Portless](https://portless.sh/) gives each checkout a named local URL. Its proxy forwards requests to the port assigned to that checkout's dev server.

## Run the app through Portless

From the app package, install Portless with [pnpm](https://pnpm.io/) and start the development server through it. React Router's `dev` command runs on [Vite](https://vite.dev/), and Portless passes `--port` to Vite. Its page does not list React Router by name, so confirm the URL it prints is the one the app answers on. Use the [Portless system requirements](https://portless.sh/#requirements) to check your runtime first.

```sh
pnpm add -D portless
pnpm exec portless run --name narrowleaf react-router dev
```

Open the URL printed by Portless. The main checkout normally gets `https://narrowleaf.localhost`. In a linked worktree on the `inbox-capture` branch, expect `https://inbox-capture.narrowleaf.localhost`. Portless uses HTTPS by default. Follow its [HTTPS setup](https://portless.sh/https) to trust the local certificate.

Once it works, put `portless run --name narrowleaf react-router dev` in the app's `dev` script so every checkout gets the same naming behavior from `pnpm run dev`.

## Check which app you opened

Leave the first server running and start the same command in a second [worktree](worktrunk.md). Open both printed URLs, make a visible edit in one checkout, and confirm that only its page updates. Pass the appropriate URL into [Playwright's base URL configuration](https://playwright.dev/docs/test-use-options) when you deliberately test a running checkout.

Portless isolates browser addresses. If both servers point to the same task store, writes still land in the same place, so keep [Worker development and test state](cloudflare-wrangler.md#separate-development-state-from-test-state) separate as well.

## The inspector port is separate

Portless gives each checkout its own URL by choosing the application port. It does not manage the debugging inspector that the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/reference/api/) opens, which listens on port 9229 by default. Two checkouts with different URLs still both ask for 9229. [Wrangler's configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) says it picks another port when the default is taken, but the plugin's page is silent about a conflict. If another Workers project is already running on your machine, its server may be the one holding 9229. Check which server holds it instead of assuming the plugin sorted it out.

> [!NOTE] Cloudflare-specific: the Workers inspector
> The Workers runtime opens a second, fixed port for debuggers, and a proxy that names the application port knows nothing about it. Any server run with a debugger enabled has the same shape: a second fixed port that the proxy never sees.

To see who holds a port, run `lsof -nP -iTCP:9229 -sTCP:LISTEN` while one server is up. It prints the owning process, or nothing. To give each checkout its own, set the plugin's `inspectorPort` option to a different number per checkout. The [`hash_port` filter in a start hook](worktrunk.md#set-up-and-tear-down-with-hooks) can pick one from the branch name, but two branches can hash alike, so check afterward.

```text
Make the Cloudflare Vite plugin's inspectorPort come from a Git-ignored local
setting with a different value in each checkout, and fail with a clear message
when it is missing. Then start this checkout and another together and show me
lsof output with exactly one listener per inspector port.
```

## Give browser tests their own state

A browser test in the same checkout as your development server shares what Portless doesn't: the state folder, and possibly the server. [Playwright's `webServer` block](https://playwright.dev/docs/test-webserver) takes `command`, `url`, `reuseExistingServer`, and `timeout`. The common `reuseExistingServer: !process.env.CI` means a local run attaches to a server already up, rows included.

So the test run gets its own server and port, a state folder made for the run and deleted after it (the plugin's `persistState` option takes a path), and `reuseExistingServer` off. [Separate development state from test state](cloudflare-wrangler.md#separate-development-state-from-test-state) shows the Worker side.

```text
Configure Playwright so a test run starts its own development server on a port
no other checkout uses, with reuseExistingServer off. Point the Cloudflare Vite
plugin's persistState at a new folder for the run and delete it afterward.
Report the row count before the test adds anything.
```

| Step                                                                     | What you should see                                                  |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Leave the development server running with "Worktree A venue notes" in it | The list has one row                                                 |
| Run one focused browser spec in the same checkout                        | It passes, and the row count it reads before adding anything is zero |
| Reload the development page                                              | "Worktree A venue notes" is still there                              |
| Look for the test's state folder                                         | It is gone                                                           |

The trap is a green run that attached to your development server. A count of zero before the first capture is the evidence it started clean, as the [persistence check](persistence-check.md#start-from-zero) does.
