---
title: Cloudflare Wrangler
description: 'Run Narrowleaf with Wrangler, isolate development and test state, then prove the deployed revision is the reviewed one and works for a real user.'
---

"Deployed" and "the thing we reviewed is what is running" are different claims. A green upload tells you Cloudflare accepted something. It doesn't tell you which commit it came from, or whether a real person can sign in, add a task, and still see it after a reload.

[Wrangler](https://developers.cloudflare.com/workers/wrangler/) is the command-line tool for [Cloudflare Workers](cloudflare-workers.md). It makes the runtime and its resources visible in the repository, and it's where the evidence for both claims comes from.

> [!NOTE] Cloudflare-specific: this whole page
> The general idea is the same on any host: the runtime configuration lives in the repository, each environment gets its own state, and every release records which source revision it came from so you can read it back. On a hosted Node.js server that record is your platform's release or image tag; here it's a Worker version and its message.

```mermaid
flowchart TD
  accTitle: Where Wrangler fits
  accDescr: Wrangler reads the project and its checked-in configuration. It runs a local Worker for development and can deploy a Worker on Cloudflare with bindings to its deployed resources.
  Code["Application code and framework build"] --> Wrangler["Wrangler reads wrangler.jsonc"]
  Wrangler --> Local["Local Worker in workerd"]
  Wrangler --> Deployed["Deployed Worker on Cloudflare"]
  Local --> Simulated["Simulated bindings"]
  Deployed --> Bound["Resources bound to the deployed Worker"]
```

## Put the runtime in the repository

The Narrowleaf scaffold lists Wrangler as a development dependency, and the [pnpm lockfile](https://pnpm.io/) pins it. In an existing project, run `pnpm add -D wrangler`. Check it with `pnpm exec wrangler --version`. To manage remote resources, run `pnpm exec wrangler login` and confirm the account with `pnpm exec wrangler whoami`.

The [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) names the Worker and its entry point, sets a compatibility date and flags, and declares the resources the code can reach. A **binding** is the object the runtime hands your code for a named resource, so the Worker needs no connection string in the source. Keep binding names stable. [Bindings and variables](https://developers.cloudflare.com/workers/wrangler/environments/) must be declared for each named environment, and each supplies its own resource behind the same name.

The trap: a section named `staging` can still point at your production resource if you copy the wrong ID. Compare resource IDs before you trust an environment. A separate Worker version can share the same data as the active one.

## Type the environment

Run `pnpm run cf-typegen` when the configuration or bindings change. The scaffold's `postinstall` and `typecheck` scripts run `wrangler types` too, which writes `worker-configuration.d.ts` with your `Env` type. If the configuration declares one binding name and the source reads another, you want the type error before you deploy, not a 500 after. `wrangler types --check` exits non-zero when a committed file is out of date. Review the [compatibility date](https://developers.cloudflare.com/workers/configuration/compatibility-dates/) and [`nodejs_compat`](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) when you add a server dependency.

Keep local secrets in a gitignored `.dev.vars` or `.env` file (the scaffold's `.gitignore` already covers both), following [Cloudflare's local secrets conventions](https://developers.cloudflare.com/workers/configuration/secrets/#local-development-with-secrets). Don't put a secret in the configuration's `vars`. Provision deployment secrets separately with `wrangler secret put` against the intended environment. A production credential belongs outside the local agent session.

## Separate development state from test state

[Local development](https://developers.cloudflare.com/workers/local-development/) runs your Worker in [`workerd`](https://github.com/cloudflare/workerd), the runtime that powers hosted Workers. [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) simulates supported bindings locally. By default that state lives in each checkout's `.wrangler/state`, so two checkouts of the repository don't share a task store. A browser test that starts another server inside the same checkout still needs its own directory.

```mermaid
flowchart TD
  accTitle: Development, test, and production state
  accDescr: The same Worker code can run against persistent local development data, disposable per-run test data, or Cloudflare resources in the deployment environment.
  Worker["Worker code and binding names"] --> Dev["Development server"]
  Worker --> Test["Test server or Workers test pool"]
  Worker --> Cloud["Deployed Worker"]
  Dev --> DevState["Per-checkout development state"]
  Test --> TestState["Disposable test state"]
  Cloud --> ProdState["Resources bound to that environment"]
```

`pnpm exec wrangler dev --persist-to <directory>` moves a standalone Worker's state. In the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/reference/api/#persiststate), pass `persistState: { path: testStateDirectory }`. Give the browser test its own server with a fresh directory, set up the task store there the same way you do for development, and seed only the rows the test needs. Disable [reuse of an existing server](https://playwright.dev/docs/test-webserver) for that run, or Playwright will quietly test your development server and its state. The [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/) isolates local storage per test file by default, but tests sharing a file still need their own fixtures or a reset.

Check it: put a row in the development task store, run the tests, and confirm the row is still there.

A binding with `remote: true` reaches a real resource from local code, so assume writes are real. [Worktrees](worktrees.md#choose-the-smallest-isolation-boundary-that-holds) picks this up when two agents share the repository.

## Use the framework's entry point

Narrowleaf uses [React Router 8 in Framework Mode](https://reactrouter.com/start/modes) with the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/). The Wrangler configuration's `main` points at `workers/app.ts`. That file is the whole Worker: it builds a request handler from `createRequestHandler` and the generated server build, and its `fetch` hands every request to it.

Read a binding by importing `env` from `cloudflare:workers` inside a loader or action. React Router 8 removed the plain-object load context, so the older `context.cloudflare.env` pattern and a `getLoadContext` function return nothing useful. Cloudflare's own framework guide still shows that pattern, which is why an agent will happily write it.

> [!NOTE] Cloudflare-specific: bindings come from `cloudflare:workers`
> A binding is the Worker's version of an environment variable that holds a live handle instead of a string. On a hosted Node.js server you'd read `process.env` or a client you construct at startup, and the entry point would be your server file.

Run `pnpm run dev` for development. Run `pnpm run preview`, which builds and then serves the built app, before you deploy. Use `pnpm exec wrangler dev` for a standalone Worker. See [how requests reach React Router](durable-objects-and-d1.md#follow-the-request-through-react-router).

## Deploy and check the result

The workshop deploys the private list to the production URL and proves it there. A staging environment is an option, not a prerequisite. If you want one, the [Cloudflare Vite setup](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/) selects it at build time with `CLOUDFLARE_ENV=staging pnpm run build`. The build generates the deployment configuration, so read its Worker name and resource IDs, and run `pnpm exec wrangler deploy` only after a build that succeeded.

Uploading a version and routing traffic to it are separate operations in [Cloudflare's versions and deployments model](https://developers.cloudflare.com/workers/versions-and-deployments/). `pnpm exec wrangler deployments status` shows the current state of production, `pnpm exec wrangler versions list` shows recent versions, and `pnpm exec wrangler tail` streams live logs. The [Wrangler command reference](https://developers.cloudflare.com/workers/wrangler/commands/workers/) covers the flags for your installed version.

If the release changes the shape of stored data, decide before you deploy whether data or code goes first, and apply the change deliberately to the target.

On a first deploy the target starts with nothing. Whatever the task store needs there (a database to create and a schema to apply, or a migration declared in the configuration) and the sign-in secrets have to be in place before the live check can pass.

## Match the deployed revision

An address bar gives you the origin. You can be at the right address and still be looking at the wrong version. So before you open the URL, connect the commit that passed review and the Alex and Sam test to the version the platform is running. That commit is the one that came out of [the review of the sign-in change](sign-in-and-authorization.md#review-it-before-it-ships).

First, deploy from a clean checkout of that commit. `git status --short` prints nothing, and `git rev-parse HEAD` prints the reviewed commit. Then build and deploy in one chained command, instead of the scaffold's `pnpm run deploy`, so a failed build stops before anything uploads and the deployment carries the commit:

```sh
pnpm run build && pnpm exec wrangler deploy --message "$(git rev-parse HEAD)"
```

`--message` labels both the Worker version and the deployment. Read it back:

```sh
pnpm exec wrangler deployments status
pnpm exec wrangler versions list
```

Find the live version in the `deployments status` output, look it up in `versions list`, which shows a message for each version that has one, and read the commit. Wrangler's documentation doesn't list the fields `deployments status` prints, so check what yours shows. Then fill in the table.

| Evidence                                           | Should say                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| The reviewed revision and its Alex and Sam receipt | Commit C                                                               |
| The live version's message                         | Commit C                                                               |
| The version it replaced at the same URL            | Nothing on a first deploy. After that, an older version, from commit B |

Every row must agree before you open the URL.

The trap is a message that's true only because you typed it. A dirty working tree deployed under a clean commit message is a lie that reads well, which is why `git status --short` comes first.

This first release goes out by hand. Later ones come from a protected workflow, which [GitHub Actions for Agents](github-actions-for-agents.md#prove-the-revision-you-will-merge) sets up.

## Run the live smoke check

The Alex and Sam test proves the boundary. This check proves the build, origin, sign-in, and storage work together for one real session. Use a fresh browser profile, a synthetic account, and the production URL, with credentials off the screen.

The deployed app must [refuse the development identity](seeded-development-user.md#refuse-the-shortcut-in-production), so start from outside with no session. Then sign in with the [real sign-in](sign-in-and-authorization.md) you built.

| Step                                            | Expected observation                        |
| ----------------------------------------------- | ------------------------------------------- |
| Open the URL with no session                    | The sign-in screen, never Alex's Inbox      |
| Sign in with the synthetic account              | The deployed Inbox loads under that account |
| Confirm "Organize a meetup" isn't already there | The Inbox has no row by that name           |
| Add "Organize a meetup"                         | One new row appears                         |
| Reload                                          | The same single row remains                 |
| Complete it, then reload again                  | It stays completed                          |
| Compare with the match table                    | The live version is the reviewed commit     |

Keep the browser's reload request (status, route, origin, time) as a witness, and find the same request in `pnpm exec wrangler tail`. Keep cookies out of any recording.

Now suppose it fails. Here's a receipt worth reading slowly.

```text
Target and version: workshop Worker, V2 from candidate C
Sign-in page: 200
Sign-in flow returns: expected application origin
First authenticated Inbox request: 500
Log for the same request: missing task store binding
Older version V1: previously verified on this target
Data change in this deployment: none
```

Sign-in works and the origin is right, so don't rebuild authentication. The log names a missing binding: fix the deployment's configuration. With no data change, `pnpm exec wrangler rollback` to V1 is also safe; it creates a new deployment that sends traffic to the older version.

Change one fact: V2 also changed stored data in a way V1 can't read. A rollback changes which code receives traffic. Connected resources aren't touched, and Cloudflare's [rollback documentation](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) warns that a prior version can fail if the data's structure changed. Establish data recovery or a forward fix before you assume a rollback restores the app.

If a step fails, say which one. With no prior verified version, stay on the last working local checkpoint and keep the release open until this check passes.

## Save the checkpoint

When every row passes, tag the commit the live version's message names, not whatever happens to be checked out, and push the tag.

```sh
git tag private-list <commit>
git push origin private-list
```

Then write the rejoin card: the repository and the `private-list` tag, the launch command (`pnpm run dev`), and the starting data, which is either empty or how to seed it. Add the live URL, the deployed version ID, and the results of this check. [The steel thread](narrowleaf-steel-thread.md#rejoin-at-any-checkpoint) explains what a rejoin card is for.

That's the first release: one journey, live, on a revision you can name. The next problem is a second agent in the same repository, and it starts with [Worktrees](worktrees.md).
