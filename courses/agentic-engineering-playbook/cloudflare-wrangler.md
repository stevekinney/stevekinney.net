---
title: Cloudflare Wrangler
description: 'Run Narrowleaf with Wrangler, isolate development and test state, then prove the deployed revision is the reviewed one and works for a real user.'
---

"Deployed" and "the thing we reviewed is what is running" are different claims. A green upload tells you Cloudflare accepted something. It doesn't tell you which commit it came from, or whether a real person can sign in, add a task, and still see it after a reload.

[Wrangler](https://developers.cloudflare.com/workers/wrangler/) is the command-line tool for [Cloudflare Workers](cloudflare-workers.md). It makes the runtime and its resources visible in the repository, and it's where the evidence for both claims comes from.

> [!NOTE] Cloudflare-specific: this whole page
> The general idea is the same on any host: the runtime configuration lives in the repository, each environment gets its own state, and every release records which source revision it came from so you can read it back. On a hosted Node.js server that record is your platform's release or image tag; here it's a Worker version and its message.

![A fork. Application code and framework build feed Wrangler, which reads wrangler.jsonc. Wrangler splits into two groups. On your machine, a local Worker in workerd uses bindings that Miniflare simulates. On Cloudflare, a deployed Worker uses resources bound to that Worker. The bindings are what differ between the two, so the same code meets different data.](assets/cloudflare-wrangler-local-and-deployed.svg)

## Put the runtime in the repository

The Narrowleaf scaffold lists Wrangler as a development dependency, and the [pnpm lockfile](https://pnpm.io/) pins it. In an existing project, run `pnpm add -D wrangler`. Check it with `pnpm exec wrangler --version`. To manage remote resources, run `pnpm exec wrangler login` and confirm the account with `pnpm exec wrangler whoami`.

The [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) names the Worker and its entry point, sets a compatibility date and flags, and declares the resources the code can reach. A **binding** is the object the runtime hands your code for a named resource, so the Worker needs no connection string in the source. Keep binding names stable. [Bindings and variables](https://developers.cloudflare.com/workers/wrangler/environments/) must be declared for each named environment, and each supplies its own resource behind the same name.

The trap: a section named `staging` can still point at your production resource if you copy the wrong ID. Compare resource IDs before you trust an environment. A separate Worker version can share the same data as the active one.

## Type the environment

Run `pnpm run cf-typegen` when the configuration or bindings change. The scaffold's `postinstall` and `typecheck` scripts run `wrangler types` too, which writes `worker-configuration.d.ts` with your `Env` type. If the configuration declares one binding name and the source reads another, you want the type error before you deploy, not a 500 after. `wrangler types --check` exits non-zero when a committed file is out of date. Review the [compatibility date](https://developers.cloudflare.com/workers/configuration/compatibility-dates/) and [`nodejs_compat`](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) when you add a server dependency.

Keep local secrets in a gitignored `.dev.vars` or `.env` file (the scaffold's `.gitignore` already covers both), following [Cloudflare's local secrets conventions](https://developers.cloudflare.com/workers/configuration/secrets/#local-development-with-secrets). Don't put a secret in the configuration's `vars`. Provision deployment secrets separately with `wrangler secret put` against the intended environment. A production credential belongs outside the local agent session.

## Separate development state from test state

[Local development](https://developers.cloudflare.com/workers/local-development/) runs your Worker in [`workerd`](https://github.com/cloudflare/workerd), the runtime that powers hosted Workers. [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) simulates supported bindings locally. By default that state lives in each checkout's `.wrangler/state`, so two checkouts of the repository don't share a task store. A browser test that starts another server inside the same checkout still needs its own directory.

![Three rows pair a server with its state. The development server keeps per-checkout state in .wrangler/state. The browser test server gets a fresh directory set with persist-to or persistState, and the Workers test pool isolates state per test file. The deployed Worker uses resources bound to its environment. A warning card under the test row says a reused Playwright server quietly tests the development state.](assets/cloudflare-wrangler-state-by-server.svg)

`pnpm exec wrangler dev --persist-to <directory>` moves a standalone Worker's state. In the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/reference/api/#persiststate), pass `persistState: { path: testStateDirectory }`. Give the browser test its own server with a fresh directory, set up the task store there the same way you do for development, and seed only the rows the test needs. Disable [reuse of an existing server](https://playwright.dev/docs/test-webserver) for that run, or Playwright will quietly test your development server and its state. The [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/) isolates local storage per test file by default, but tests sharing a file still need their own fixtures or a reset.

Check it: put a row in the development task store, run the tests, and confirm the row is still there.

A binding with `remote: true` reaches a real resource from local code, so assume writes are real. [Worktrees](worktrees.md#choose-the-smallest-isolation-boundary-that-holds) picks this up when two agents share the repository.

## Use the framework's entry point

Narrowleaf uses [React Router 8 in Framework Mode](https://reactrouter.com/start/modes) with the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/). The Wrangler configuration's `main` points at `workers/app.ts`. That file is the whole Worker: it builds a request handler from `createRequestHandler` and the generated server build, and its `fetch` hands every request to it.

Read a binding by importing `env` from `cloudflare:workers` inside a loader or action. React Router 8 removed the plain-object load context, so the older `context.cloudflare.env` pattern and a `getLoadContext` function return nothing useful. Cloudflare's own framework guide still shows that pattern, which is why an agent will happily write it.

> [!NOTE] Cloudflare-specific: bindings come from `cloudflare:workers`
> A binding is the Worker's version of an environment variable that holds a live handle instead of a string. On a hosted Node.js server you'd read `process.env` or a client you construct at startup, and the entry point would be your server file.

Run `pnpm run dev` for development. Run `pnpm run preview`, which builds and then serves the built app, before you deploy. Use `pnpm exec wrangler dev` for a standalone Worker. See [how requests reach React Router](durable-objects-and-d1.md#follow-the-request-through-react-router).

## Before the first deploy

A first deploy needs four things I can't hand you. Two of them shape the sign-in change, so all four get settled before that change is reviewed, which is why [the sign-in ticket](sign-in-and-authorization.md#write-the-third-ticket) sends you here first. Before you deploy, confirm each one.

- **An account**: `pnpm exec wrangler login` signs Wrangler in through your browser, and `pnpm exec wrangler whoami` shows who it will act as.
- **The production URL**: Without a domain of your own, a Worker is served at `<worker name>.<your subdomain>.workers.dev`. The name is the `name` in `wrangler.jsonc`. The subdomain belongs to your account, and the dashboard shows it under Workers & Pages as "Your subdomain," with a link to change it. That hostname is the passkey's relying party ID, and its `https://` form is the expected origin.
- **The production task store**: If you chose D1, `pnpm exec wrangler d1 create <name>` prints the database ID. The persistence step already wrote a binding for the local store, so copy the printed `database_id` into that entry. Leave `--update-config` off: it appends a second binding next to the one you have. The local store is keyed by that ID, so the next local run starts from a new, empty file. Run `pnpm exec wrangler d1 migrations apply <name> --local` again before you start the dev server. The schema goes on the real database later, from the reviewed commit and [right before the deploy](#match-the-deployed-revision), because the sign-in change adds tables of its own. If you chose a Durable Object, there is no store to create by hand: the class is declared under `migrations` in the configuration, with a tag and `new_sqlite_classes`. Either way, commit the configuration before the review, so the commit the reviewer reads is the one you deploy.
- **The first-enrollment secret**: `pnpm exec wrangler secret put FIRST_ENROLLMENT_SECRET` prompts for the value, so it never sits in a file. Pick a value you can paste again, such as one your password manager generates: the smoke check asks for it, and Cloudflare never shows it back. On a Worker that has never been deployed, Wrangler asks whether to create it and add the secret. Say yes. Set every secret before the deploy you mean to check: `secret put` on a live Worker creates a new version and deploys it at once, and that version won't carry your commit. A later deploy leaves secrets in place.

## Deploy and check the result

We deploy the private list to the production URL and prove it there. A staging environment is an option, not a prerequisite. If you want one, the [Cloudflare Vite setup](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/) selects it at build time with `CLOUDFLARE_ENV=staging pnpm run build`. The build generates the deployment configuration, so read its Worker name and resource IDs, and run `pnpm exec wrangler deploy` only after a build that succeeded.

Uploading a version and routing traffic to it are separate operations in [Cloudflare's versions and deployments model](https://developers.cloudflare.com/workers/versions-and-deployments/). `pnpm exec wrangler deployments status` shows the current state of production, `pnpm exec wrangler versions list` shows recent versions, and `pnpm exec wrangler tail` streams live logs. The [Wrangler command reference](https://developers.cloudflare.com/workers/wrangler/commands/workers/) covers the flags for your installed version.

If the release changes the shape of stored data, decide before you deploy whether data or code goes first, and apply the change deliberately to the target.

On a first deploy the target starts with nothing. [Before the first deploy](#before-the-first-deploy) lists what has to be in place, and all of it comes before the deploy you check.

## Match the deployed revision

An address bar gives you the origin. You can be at the right address and still be looking at the wrong version. So before you open the URL, connect the commit that passed review and the Alex and Sam test to the version the platform is running. That commit is the one that came out of [the review of the sign-in change](sign-in-and-authorization.md#review-it-before-it-ships).

![Three stacked stages. First, deploy from a clean checkout of the reviewed commit: git status prints nothing, with D1 the schema is applied from that checkout, then one chained command builds and deploys with the commit as the message, and the live version carries it. Second, read it back with wrangler deployments status and wrangler versions list. Third, the reviewed revision and the live version message must both say Commit C, beside the replaced version: on a first deploy nothing with a commit, at most a placeholder Worker, and after that an older one from commit B.](assets/cloudflare-wrangler-reviewed-commit-to-live.svg)

First, deploy from a clean checkout of that commit. `git status --short` prints nothing, and `git rev-parse HEAD` prints the reviewed commit. Narrowleaf’s SQLite-backed Durable Objects apply their pending schema steps when they open. If you are adapting this exercise to a D1 app, apply the schema from that same checkout now. `pnpm exec wrangler d1 migrations apply <name> --remote` runs every migration the real database hasn't seen, the sign-in tables included. Then build and deploy in one chained command, instead of the scaffold's `pnpm run deploy`, so a failed build stops before anything uploads and the deployment carries the commit:

```sh
pnpm run build && pnpm exec wrangler deploy --message "$(git rev-parse HEAD)"
```

`--message` labels both the Worker version and the deployment. Read it back:

```sh
pnpm exec wrangler deployments status
pnpm exec wrangler versions list
```

Find the live version in the `deployments status` output, look it up in `versions list`, which shows a message for each version that has one, and read the commit. Wrangler's documentation doesn't list the fields `deployments status` prints, so check what yours shows. Then fill in the table.

| Evidence                                           | Should say                                                                                                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| The reviewed revision and its Alex and Sam receipt | Commit C                                                                                                                                           |
| The live version's message                         | Commit C                                                                                                                                           |
| The version it replaced at the same URL            | On a first deploy, nothing that carries a commit: at most the placeholder Worker `secret put` created. After that, an older version, from commit B |

Every row must agree before you open the URL. If you set a secret after this deploy, the live version is a newer one with no commit in its message. Run the chained command again and read the versions back.

The trap is a message that's true only because you typed it. A dirty working tree deployed under a clean commit message is a lie that reads well, which is why `git status --short` comes first.

This first release goes out by hand. Later ones come from a protected workflow, which [GitHub Actions for Agents](github-actions-for-agents.md#prove-the-revision-you-will-merge) sets up.

## Run the live smoke check

The Alex and Sam test proves the boundary. This check proves the build, origin, sign-in, and storage work together for one real session. Use a fresh browser profile, a synthetic account, and the production URL, with credentials off the screen.

The deployed app must [refuse the development identity](seeded-development-user.md#refuse-the-shortcut-in-production), so start from outside with no session. The synthetic account doesn't exist on the live target yet, so the walk enrolls it with the secret you set [before the deploy](#before-the-first-deploy), then uses the [real sign-in](sign-in-and-authorization.md) you built.

| Step                                                                          | Expected observation                        |
| ----------------------------------------------------------------------------- | ------------------------------------------- |
| Open the URL with no session                                                  | The sign-in screen, never Alex's Inbox      |
| Enroll a passkey for the synthetic account, using the first-enrollment secret | Enrollment succeeds                         |
| Sign out, then sign in with that passkey                                      | The deployed Inbox loads under that account |
| Confirm "Organize a meetup" isn't already there                               | The Inbox has no row by that name           |
| Add "Organize a meetup"                                                       | One new row appears                         |
| Reload                                                                        | The same single row remains                 |
| Complete it, then reload again                                                | It stays completed                          |
| Compare with the match table                                                  | The live version is the reviewed commit     |

Keep the browser's reload request (status, route, origin, time) as a witness, and find the same request in `pnpm exec wrangler tail`. Start the tail first, then make that reload on its own. The tail is a live sample, not a ledger: under a burst it [drops lines](https://developers.cloudflare.com/workers/wrangler/commands/workers/#tail). Cloudflare's documentation promises a warning when that happens. Expect the dropping and don't count on the warning: an agent driving this walk can send thirty requests in a second, see a third of them, and get nothing that says the rest are missing. Keep cookies out of any recording.

> [!NOTE] The deploy gave this version a second address
> Wrangler warned that `preview_urls` isn't in `wrangler.jsonc` and defaults to on along with `workers_dev`. So the version you just checked also answers at a public [Version URL](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/), `<version prefix>-<worker name>.<your subdomain>.workers.dev`, where the prefix is the first eight characters of the version ID. It runs the same code against the same data. It isn't an origin you configured, so the sign-in must refuse it: open it with no session, try to sign in, and expect a refusal. Set `"preview_urls": false` in a later change if you don't want a second address at all.

Keep the profile that holds the passkey, too. On every later release the account already exists, with its completed "Organize a meetup" row. Sign in with that passkey, skip the enrollment row, confirm the rows from the last release are still there, and add a title the account hasn't used. If the passkey is gone, enroll a new synthetic account with the secret.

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

When every row passes, save the checkpoint in your workshop repository. The [reference build’s production record](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/steel-thread-in-production.md) can give you an exact deployed revision and its evidence if you are following the reference build. Use the revision recorded there, with the checks that ran on it. The [post-merge receipt](https://github.com/stevekinney/narrowleaf/pull/37#issuecomment-7555206597) records the signed-out result and the remaining checks. Your checkpoint needs its own signed-in result. The commit is the one the live version's message names, not whatever happens to be checked out. If it sits on a branch, merge it into `main`. Push `main`, tag that commit, and push the tag.

```sh
git push origin main
git tag private-list <commit>
git push origin private-list
```

Write `Rejoin Cards/private-list.md` in [the vault](where-state-lives.md#start-a-fresh-vault). Record the repository and the `private-list` tag, the launch command (`pnpm run dev`), and the starting data, which is either empty or how to seed it. Add the live URL, the deployed version ID, and the results of this check. Link the new card from `Narrowleaf.md`. Last, mark "Deploy a private task list" Done in Linear with those results. That unblocks "Prepare storage for next actions."

That's the first release: one journey, live, on a revision you can name. The next problem is a second agent in the same repository, and it starts with [Worktrees](worktrees.md).
