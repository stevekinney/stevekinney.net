---
title: Portless
description: 'Run two React Router development servers side by side and give each worktree a stable browser URL.'
---

If one agent is working on quick capture and another is fixing review, both need to open the app. [Portless](https://portless.sh/) gives each checkout a named local URL. Its proxy forwards requests to the port assigned to that checkout's dev server.

## Run the app through Portless

From the app package, install Portless with [pnpm](https://pnpm.io/) and start [Vite](https://vite.dev/) through it. Use the [Portless system requirements](https://portless.sh/#requirements) to check your runtime first.

```sh
pnpm add -D portless
pnpm exec portless run --name narrowleaf vite
```

Open the URL printed by Portless. The main checkout normally gets `https://narrowleaf.localhost`. In a linked worktree on the `inbox-capture` branch, expect `https://inbox-capture.narrowleaf.localhost`. Portless uses HTTPS by default. Follow its [HTTPS setup](https://portless.sh/https) to trust the local certificate.

Once it works, put `portless run --name narrowleaf vite` in the app's `dev` script so every checkout gets the same naming behavior from `pnpm run dev`.

## Check which app you opened

Leave the first server running and start the same command in a second [worktree](worktrunk.md). Open both printed URLs, make a visible edit in one checkout, and confirm that only its page updates. Pass the appropriate URL into [Playwright's base URL configuration](https://playwright.dev/docs/test-use-options) when you deliberately test a running checkout.

Portless isolates browser addresses. If both servers point to the same database, writes still land in the same place. Keep [Worker development and test state](cloudflare-wrangler.md#separate-development-state-from-test-state) separate as well.
