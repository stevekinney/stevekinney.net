---
title: Cloudflare Wrangler
description: 'Run a Worker locally with Wrangler, isolate development and test state, generate binding types, and verify a deployed revision.'
---

Say your agent needs to build an inbox backed by a database. You should be able to open a second checkout, run the Worker there, and let the tests write rows without touching the inbox you're clicking through. If you're building on [Cloudflare Workers](cloudflare-workers.md), [Wrangler](https://developers.cloudflare.com/workers/wrangler/) is the command-line tool that makes the runtime and its resources visible in the repository.

```mermaid
flowchart TD
  accTitle: Where Wrangler fits
  accDescr: Wrangler reads the project and its checked-in configuration. It runs a local Worker for development and can deploy a Worker on Cloudflare with bindings to its deployed resources.
  Code["Application code and framework build"] --> Wrangler["Wrangler reads wrangler.jsonc"]
  Wrangler --> Local["Local Worker in workerd"]
  Wrangler --> Deployed["Deployed Worker on Cloudflare"]
  Local --> Simulated["Simulated D1, KV, and R2"]
  Deployed --> Bound["Cloud D1, KV, R2, and other bound resources"]
```

## Put the runtime in the repository

Install Wrangler as a development dependency with the project's package manager and commit the lockfile. In a [Bun](https://bun.sh/) project, run `bun add -d wrangler`. The examples use `bun run wrangler` to invoke the installed command. Authenticate with `bun run wrangler login` when you need to manage remote resources.

The [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/) names the Worker and its entry point, sets a compatibility date and flags, and declares the resources the code can reach. A **binding** is the object the runtime hands your code for a named resource. A `DATABASE` binding gives the Worker a handle to one [D1 database](https://developers.cloudflare.com/d1/), so the Worker can call `env.DATABASE.prepare()` without a connection string. [KV](https://developers.cloudflare.com/kv/), [R2](https://developers.cloudflare.com/r2/), [Durable Objects](https://developers.cloudflare.com/durable-objects/), [Queues](https://developers.cloudflare.com/queues/), [Workflows](https://developers.cloudflare.com/workflows/), and [other Workers](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) have bindings too.

When you set up D1, you can provision it with `wrangler d1 create` and use the returned database ID in the configuration. Keep the binding name stable. Configure each named environment with its own resource IDs and variables. A section named `staging` can still point to your production database if you copy the wrong ID. For preview isolation, verify the database the preview actually binds to. A separate Worker version can share the same data as the active version.

## Type the environment

Run `bun run wrangler types` when the runtime configuration or bindings change. The [generated types](https://developers.cloudflare.com/workers/languages/typescript/) describe the Worker APIs and environment your code can use. If the configuration says `DATABASE` and the source says `env.DB`, you want to see the error before you deploy. Have CI generate the types before checking the project, or run `wrangler types --check` if you commit the generated file.

Keep local secrets in a gitignored `.dev.vars` or `.env` file following [Cloudflare's local secrets conventions](https://developers.cloudflare.com/workers/configuration/secrets/#local-development-with-secrets). Provision deployment secrets separately with `wrangler secret put` against the intended environment. A production credential belongs in the protected deployment environment, outside the local agent session.

## Separate development state from test state

[Local development](https://developers.cloudflare.com/workers/local-development/) runs your Worker in [`workerd`](https://github.com/cloudflare/workerd), the runtime that powers hosted Workers. [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) simulates supported bindings locally. Keeping the default persistence inside each checkout separates two development servers. You still need a separate state directory when a browser test starts another server inside the same checkout.

```mermaid
flowchart TD
  accTitle: Development, test, and production state
  accDescr: The same Worker code can run against persistent local development data, disposable per-run test data, or Cloudflare resources in the deployment environment.
  Worker["Worker code and binding names"] --> Dev["Development server"]
  Worker --> Test["Test server or Workers test pool"]
  Worker --> Cloud["Deployed Worker"]
  Dev --> DevState["Per-worktree development state"]
  Test --> TestState["Disposable test state"]
  Cloud --> ProdState["Resources bound to that environment"]
```

For a plain Worker with a D1 binding named `DATABASE`, use the same persistence directory for the [local migration](https://developers.cloudflare.com/d1/wrangler-commands/#d1-migrations-apply) and the server that will read it:

```sh
bun run wrangler d1 migrations apply DATABASE --local --persist-to .wrangler/dev
bun run wrangler dev --persist-to .wrangler/dev
```

Have the browser test start its own server with a fresh persistence directory, apply the same migrations there, and seed only the rows the test needs. Point the test at that server's actual URL. The [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/isolation-and-concurrency/) isolates local storage per test file by default. Tests sharing a file still need their own fixtures or reset when their mutations could interfere. Put a row in the development database, run the tests, and check that the row is still there.

A supported binding with `remote: true` accesses a real resource from local code. Use an explicitly designated development resource for that, and assume writes there are real. Local simulation gives you a fast feedback loop. A preview or deployment smoke test covers the behavior that depends on the hosted platform. For the wider environment model, see [Worktrees](worktrees.md#choose-the-smallest-isolation-boundary-that-holds).

## Use the framework's entry point

For a plain Worker, start with `wrangler dev`. A framework can own the build and provide its own dev server. For React Router 8, start with the [React Router Cloudflare guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/) and the [Cloudflare Vite plugin guide](https://developers.cloudflare.com/workers/vite-plugin/). Run the scripts that setup provides, and verify the installed React Router version against its Cloudflare adapter. Wrangler still owns the Worker configuration, binding types, and deployment commands in those setups. See [Follow the request through your framework](durable-objects-and-d1.md#follow-the-request-through-your-framework) for the two local architectures with a realtime backend.

For an existing framework project without Cloudflare configuration, run `bun run wrangler setup --dry-run` to see what [automatic configuration](https://developers.cloudflare.com/workers/framework-guides/automatic-configuration/) would change before you apply it. Review the adapter, build script, and deployment target it proposes.

Wrangler manages the app's contact with Cloudflare. A broader platform may also use [Terraform](https://developer.hashicorp.com/terraform) to provision resources with their own ownership and lifecycle. Check which tool owns a resource before editing it from a second tool. Cloudflare also documents its broader [`cf` command-line tool](https://developers.cloudflare.com/cf/). Use the Wrangler commands in this lesson for the Worker lifecycle.

## Deploy and check the result

Start with a configured staging environment. Verify its bindings, run any required remote migrations deliberately against that target, and deploy with `bun run wrangler deploy --env staging` for a plain Worker. If the framework supplies a deploy script, use that script with the staging target. Use `wrangler deployments list` to identify what's active, `wrangler versions list` to inspect uploaded Worker versions, and `wrangler tail` for live invocation logs. The [Wrangler command reference](https://developers.cloudflare.com/workers/wrangler/commands/) covers flags and resource commands for the installed version.

Uploading a version and routing traffic to it are separate operations in [Cloudflare's versions and deployments model](https://developers.cloudflare.com/workers/versions-and-deployments/). A Worker rollback changes which code receives traffic. Modified data and applied schema changes stay in place, so test an upgrade against an older database fixture before release.

[GitHub Actions](github-actions-for-agents.md) can run the build and release from a protected environment. Save the source revision and deployment identity, then check a live URL with the behavior that justified the release. For the inbox, load an existing record after the upgrade. The fact that Wrangler finished uploading is only the beginning of that check.
