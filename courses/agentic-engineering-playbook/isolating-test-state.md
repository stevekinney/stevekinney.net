---
title: Isolating Test State
description: 'Keep development, test, and demonstration data apart, give each test run its own server and store, and send artifacts where another run cannot overwrite them.'
---

Two agents run the browser suite at once. One attaches to a development server that is already up and fails when a task count comes back one too high. The other's run deletes a screenshots folder and takes the first agent's evidence with it. The tests are fine. They share something nobody named.

> [!NOTE] Cloudflare-specific: local storage and the Workers test pool
> The general idea is a disposable store and server per test run. On a hosted Node.js server that is a scratch database plus a dev server on its own port. The Cloudflare parts below are `persistState`, [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/), and the Workers Vitest integration.

[Portless](portless.md#give-browser-tests-their-own-state) covers the first move: a run gets its own server and state folder. This lesson adds migrations, the browser, artifacts, and what a test does when the machine is busy. At the deployment step, [Separate development state from test state](cloudflare-wrangler.md#separate-development-state-from-test-state) drew the same split with production beside it.

## Three kinds of state

Narrowleaf has three kinds of data, each with its own lifetime and owner.

| Kind          | Lives                   | Made by                             | Contains                                                                        |
| ------------- | ----------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| Development   | As long as the checkout | You, by using the app               | Alex's Inbox as you left it, from the [seeded user](seeded-development-user.md) |
| Test          | One test run            | The test run, then deleted          | Only the rows a test creates for itself                                         |
| Demonstration | Until you reset it      | A seed script you run before a talk | A known list, such as "Organize a meetup" in the Inbox                          |

Keep each set in its own seed, and never let one call another. A development seed that grows demonstration rows is how a test ends up depending on "Organize a meetup". The test seed is the smallest: an empty store with migrations applied, plus whatever the test inserts. The demonstration seed should rebuild from empty in seconds; the [persistence check](persistence-check.md#start-from-zero) shows starting from zero.

## Three levels of isolation

Pick the cheapest level that stops the collision you actually have.

![Three nested boxes, outermost first. The worktree level stops two checkouts overwriting each other's development state. Inside it, the test run level, marked as built here, stops a run polluting your development server, or two runs in one checkout. Inside that, the test case level stops one test's rows leaking into the next. On the right, what each level costs: almost nothing, a server, a port and a state folder, and unique data per test.](assets/isolating-test-state-nested-levels.svg)

| Level     | Protects against                                                                         | Costs                                                                                                                         |
| --------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Worktree  | Two checkouts overwriting each other's development state                                 | Almost nothing: [local state](cloudflare-development-environments.md#where-local-state-lives) is already inside each checkout |
| Test run  | A test run attaching to, or polluting, your development server; two runs in one checkout | A server, a port, and a state folder per run, plus cleanup                                                                    |
| Test case | One test's rows leaking into the next test in the same file                              | Unique data per test, or a slower reset between tests                                                                         |

The worktree boundary is free, and this lesson builds the run boundary. The test-case boundary is a habit about data, and I'd rather have the habit than a reset between every test.

## Give a test run its own server

The run needs a name, a port, and a folder before Playwright starts. Generate those values once, in a small script, and hand them down through the environment. That script is the _test launcher_, and I think it is worth writing. The browser tests run with [Playwright](https://playwright.dev/).

![A flow from left to right. The test launcher generates three values once and passes them in the environment: RUN_PORT, an unused port; RUN_FOLDER, under .scratch/runs; and RUN_IDENTIFIER, which names the run and its folder. RUN_PORT goes to the Playwright webServer, a dev server started with strictPort that is never reused. RUN_FOLDER goes to the Vite plugin's persistState and to the outputDir and HTML report. Below, the launcher checks the exit code: a pass deletes the folder, a fail keeps it for the trace.](assets/isolating-test-state-launcher.svg)

```ts
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import net from 'node:net';

const runIdentifier = `narrowleaf-workshop-a-${randomBytes(4).toString('hex')}`;
const runFolder = `.scratch/runs/${runIdentifier}`;

const probe = net.createServer();
await new Promise<void>((resolve) => probe.listen(0, resolve));
const { port } = probe.address() as net.AddressInfo;
await new Promise((resolve) => probe.close(resolve));

const child = spawn('pnpm', ['exec', 'playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    RUN_IDENTIFIER: runIdentifier,
    RUN_FOLDER: runFolder,
    RUN_PORT: String(port),
  },
});
child.on('exit', (code) => {
  if (code === 0) rmSync(runFolder, { recursive: true, force: true });
  process.exit(code ?? 1);
});
```

The sample spells the worktree identifier out to stay short. In your launcher, read it from [the environment file](agent-ready-development-environments.md#describe-the-environment-in-a-file-a-program-can-read). A passing run deletes its folder on the way out. A failing run leaves it, because that folder holds the trace.

Node's [`net`](https://nodejs.org/api/net.html) module assigns an unused port when you listen on port `0`. Another process could grab the port first, so the server must fail loudly instead of drifting to the next one. The [Vite](https://vite.dev/) server option [`strictPort`](https://vite.dev/config/server-options) does that: it exits if the port is taken instead of trying another. [React Router](https://reactrouter.com/)'s `dev` command accepts `--port` and `--strictPort`.

Playwright's [`webServer`](https://playwright.dev/docs/test-webserver) block then starts the server for the run and shuts it down afterward.

```ts
import { defineConfig } from '@playwright/test';

const port = process.env.RUN_PORT;

export default defineConfig({
  webServer: {
    command: `pnpm exec react-router dev --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
  use: { baseURL: `http://localhost:${port}` },
});
```

With `reuseExistingServer` false, Playwright throws if something is already listening, so a green run is never a run against your development server. The server's environment defaults to the launcher's, so `RUN_FOLDER` reaches it.

When one command is not enough, start the server from code. Vite's [JavaScript API](https://vite.dev/guide/api-javascript) has `createServer`, `listen()`, and `close()`. Playwright's [global setup](https://playwright.dev/docs/test-global-setup-teardown) can return a function that runs as the teardown, though its documentation recommends setup projects with a `teardown` property.

## Give a test run its own store

Point the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/)'s [`persistState`](https://developers.cloudflare.com/workers/vite-plugin/reference/api/) at the run folder, and the browser run's store starts empty.

```ts
import { cloudflare } from '@cloudflare/vite-plugin';

const runFolder = process.env.RUN_FOLDER;

// In the plugins array of vite.config.ts
cloudflare({
  viteEnvironment: { name: 'ssr' },
  persistState: runFolder ? { path: `${runFolder}/state` } : true,
});
```

Without `RUN_FOLDER` the option stays `true`, its default, so `pnpm run dev` keeps writing to `.wrangler/state`.

Then apply migrations before the first test, and insert only what a test needs. If you chose D1, the launcher can first run `pnpm exec wrangler d1 migrations apply <database> --local --persist-to <run folder>/state`, because Wrangler and the Vite plugin read the same files when given the same path.

The [Workers Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/) is the other half. It runs [Vitest](https://vitest.dev/) tests inside the Workers runtime and isolates local storage _per test file_. It does not reset storage between tests in one file, and test files run concurrently by default.

For D1, the plugin reads migrations in Node and applies them inside the runtime. The installed `@cloudflare/vitest-plugin` exports `cloudflareTest` and `readD1Migrations`, and `cloudflare:test` exports `applyD1Migrations`.

```ts
import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations(path.join(__dirname, 'migrations'));
      return {
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      };
    }),
  ],
  test: { setupFiles: ['./test/apply-migrations.ts'] },
});
```

The setup file calls `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`, where `env` comes from `cloudflare:workers` and `DB` is whatever you named the binding. This helper is for D1 only, so if you chose a Durable Object store it does not apply.

Inside one file, delete the rows a test created, give each test unique keys, or move tests that need independent storage into separate files. The documentation warns against `reset()` or whole-table deletes between concurrent tests in one file. A binding with `remote: true` is the exception to all of this: writes go to the real resource, so keep it out of the test configuration.

## Isolate the browser

Every Playwright test gets a fresh [browser context](https://playwright.dev/docs/browser-contexts), so cookies and storage never leak between tests. A test that needs two people, such as Sam trying to complete Alex's task, can create a second context. [Test with Alex and Sam](sign-in-and-authorization.md#test-with-alex-and-sam) is the same pair at the handler level.

Playwright's [authentication guide](https://playwright.dev/docs/auth) saves signed-in state with `storageState` and warns that the file can hold sensitive cookies, so keep it out of Git. For tests that change server-side state it describes one account per parallel worker, keyed on `testInfo.parallelIndex`.

[Fixtures](https://playwright.dev/docs/test-fixtures) are where per-test data lives. A test-scoped fixture is set up before each test that asks for it and torn down after, so one that creates a task with a unique title and removes it gives every test its own row.

## Keep artifacts apart

Playwright's `outputDir` defaults to `test-results` and, per its [configuration reference](https://playwright.dev/docs/api/class-testconfig), is cleaned at the start of a run. That is the deleted screenshots from the opening. Point it into the run folder, along with the report, in the same `playwright.config.ts` as the `webServer` block.

```ts
import { defineConfig } from '@playwright/test';

const runFolder = process.env.RUN_FOLDER ?? '.scratch/runs/local';

export default defineConfig({
  outputDir: `${runFolder}/results`,
  reporter: [['html', { outputFolder: `${runFolder}/report`, open: 'never' }]],
});
```

The HTML reporter takes `outputFolder` and `open` as [reporter options](https://playwright.dev/docs/test-reporters). The run folder sits under `.scratch`, which Git ignores. Keep a failing run's folder until someone has read it. [Retention and cache eviction](resource-lifecycle.md#retention-and-cache-eviction) covers what happens to the others.

## Write tests that survive a busy machine

A test that passes alone and fails beside three other agents is usually waiting on the wrong thing. Playwright's [guidance](https://playwright.dev/docs/best-practices) is to use web-first assertions, which retry until the condition holds, and to keep tests independent. So wait on a condition, such as a row appearing, never on a fixed sleep. Give each test data of its own, such as a title with a random suffix.

Playwright's `workers` default to half of the logical cores, and Vitest has `--maxWorkers`. [Cap the workers inside one run](pueue.md#cap-the-workers-inside-one-run) shows how to size them, and [Regression or load](pueue.md#regression-or-load) tells a failure from a loaded machine.

When a test times out under load, the timeout is the measurement. Never raise it to get green. Remove the load, or find what the test is really waiting for.
