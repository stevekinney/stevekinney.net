---
title: Portless
description: 'Run two React Router development servers side by side and give each worktree a stable browser URL.'
---

If one agent is working on quick capture and another is fixing review, both need to open the app. [Portless](https://portless.sh/) gives each checkout a named local URL. Its proxy forwards requests to the port assigned to that checkout's dev server.

## Run the app through Portless

From the app package, install Portless with [pnpm](https://pnpm.io/) and start the development server through it. React Router's `dev` command runs on [Vite](https://vite.dev/), and Portless adds `--port`, `--strictPort`, and `--host` to it. Confirm the URL it prints is the one the app answers on. Use the [Portless system requirements](https://portless.sh/#requirements) to check your runtime first.

```sh
pnpm add -D portless
pnpm exec portless run --name narrowleaf react-router dev
```

Open the URL printed by Portless. The main checkout normally gets `https://narrowleaf.localhost`. In a linked worktree on the `inbox-capture` branch, expect `https://inbox-capture.narrowleaf.localhost`. Portless uses HTTPS by default. Follow its [HTTPS setup](https://portless.sh/https) to trust the local certificate. A passkey is bound to the address you open, so the real sign-in mode sees each of these names as a different site. [Enroll a passkey](sign-in-and-authorization.md#enroll-a-passkey) covers the origin and relying party ID.

Once it works, put `portless run --name narrowleaf react-router dev` in the app's `dev` script so every checkout gets the same naming behavior from `pnpm run dev`.

## Check which app you opened

Commit the `dev` script and the lockfile, and push them. A worktree made before that commit has no Portless in it, and `pnpm exec portless` there says the command isn't found. Then leave the first server running, create a second [worktree](worktrunk.md) from `origin/main`, and run `pnpm run dev` in it. Open both printed URLs, make a visible edit in one checkout, and confirm that only its page updates. Pass the appropriate URL into [Playwright's base URL configuration](https://playwright.dev/docs/test-use-options) when you deliberately test a running checkout.

Portless isolates browser addresses. If both servers point to the same task store, writes still land in the same place, so keep [Worker development and test state](cloudflare-wrangler.md#separate-development-state-from-test-state) separate as well.

## Run more than one service

If a checkout runs a second server, such as an API beside the web app, give it a dotted name. [Portless](https://portless.sh/) documents `api.myapp` serving `https://api.myapp.localhost`.

```sh
pnpm exec portless run --name api.narrowleaf <command that starts the API>
```

Narrowleaf's Worker runs inside the same Vite server, so you may not need this. In a linked worktree Portless puts the branch in front, so the API in `workshop-a` is `https://workshop-a.api.narrowleaf.localhost`. The default label is only the last `/` segment of the branch, so `team-a/login` and `team-b/login` would collide. Setting `worktree.prefix` to `branch` in the [configuration](https://portless.sh/configuration) keeps all of it.

One service learns another's URL from Portless. When Portless starts several apps in one monorepo run, each app receives a `PORTLESS_URL_<APP>` variable for every app in the run, so the web app reads the API's address from `PORTLESS_URL_API_NARROWLEAF`. Otherwise run `portless get api.narrowleaf`, or `eval "$(portless env API_URL=api.narrowleaf)"` to export `API_URL`. Both are worktree-aware. The trap is a hardcoded `https://api.narrowleaf.localhost`, which calls the main checkout's server.

## Let an agent find the URL

An agent shouldn't build a URL from the branch name or scrape a terminal. From inside the checkout, `pnpm exec portless get narrowleaf --json` prints the name, hostname, and URL as JSON, plus `port` when a matching route is active. It exits 0 whether or not anything is serving that name, so a missing `port` is how a script learns the server isn't up. `portless list --json` prints every active route with its hostname, URL, port, and process ID.

Print the URL in the setup output and write it to `services.web` in [the environment file a program can read](agent-ready-development-environments.md#describe-the-environment-in-a-file-a-program-can-read), so an agent without Portless still has an answer.

## The inspector port is separate

Portless gives each checkout its own URL by choosing the application port. It does not manage the debugging inspector that the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/reference/api/) opens, which listens on port 9229 by default. Two checkouts with different URLs still both ask for 9229. The plugin's page doesn't say what happens next. Version 1.72 of the plugin takes the next free port and prints a one-line warning, so a debugger pointed at 9229 may be attached to the other checkout. If another Workers project is already running on your machine, its server may be the one holding 9229. Check which server holds a port before you attach to it.

![Two checkouts side by side. The main checkout is served at https://narrowleaf.localhost and the linked worktree at https://inbox-capture.narrowleaf.localhost, each on its own assigned application port. Arrows from both converge on one box, inspector port 9229, the Cloudflare Vite plugin's default, which both ask for. Below it, in red, a debugger may attach to the other checkout. In teal, the fix is to set inspectorPort to a different number in each checkout.](assets/portless-one-port-not-both.svg)

> [!NOTE] Cloudflare-specific: the Workers inspector
> The Workers runtime opens a second port for debuggers, and a proxy that names the application port knows nothing about it. Any server run with a debugger enabled has the same shape: a second port that the proxy never sees.

To see who holds a port, run `lsof -nP -iTCP:9229 -sTCP:LISTEN` while one server is up. It prints the owning process, or nothing. To give each checkout its own, set the plugin's `inspectorPort` option to a different number per checkout. The [`hash_port` filter in a start hook](worktrunk.md#set-up-and-tear-down-with-hooks) can pick one from the branch name, but two branches can hash alike, so check afterward. Keep the number out of `.dev.vars`, which [the start hook copies](worktrunk.md#provision-what-git-ignores) into every new checkout unchanged.

```text
Make the Cloudflare Vite plugin's inspectorPort come from a Git-ignored local
file of its own, not .dev.vars, with a different value in each checkout. The
development server fails with a clear message when the file is missing. A build
must not need it. Have a pre-start step in .config/wt.toml write that file for a
new checkout, using Worktrunk's hash_port filter on the branch name. That hook
runs only when a worktree is created, so write the file for this checkout now
too. Then create a throwaway checkout with wt switch --create, start it and this
one together, and show me lsof output with exactly one listener per inspector
port. Remove the throwaway checkout afterward.
```

The file is written in `pre-start` for the same reason [the settings are copied there](worktrunk.md#provision-what-git-ignores): the server reads it when it starts. The throwaway checkout is made from your last commit, which doesn't have the agent's change yet. Expect the agent to commit first or to carry its change across by hand, and read which it did.

## When a port has to be exact

Without `server.strictPort`, Vite [tries the next port](https://vite.dev/config/server-options) when the one you asked for is taken. A test pointed at 5173 can then reach another checkout's server and pass. Set `server.strictPort` to `true`, or pass `--strictPort` to `vite`, and it exits instead. Portless assigns the port itself; `--app-port` pins one when something outside the checkout needs it.

A disposable test server is the opposite case. Start it from test code, listen on port 0, and read the port back: Node's [`net` documentation](https://nodejs.org/api/net.html) says the operating system assigns an unused one. [Give a test run its own server](isolating-test-state.md#give-a-test-run-its-own-server) covers that case.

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

If the state folder is still there after a run, look at how the server was stopped. Playwright kills its `webServer` process outright unless the block sets `gracefulShutdown`, so cleanup written into the server's own exit never runs.

That's everything [the two-worktree walk](worktrees.md#walk-two-narrowleaf-worktrees) needs, so go back and run it. When two checkouts start fighting over the machine itself, [Pueue, lockf, and Resource Contention](pueue.md) is next.
