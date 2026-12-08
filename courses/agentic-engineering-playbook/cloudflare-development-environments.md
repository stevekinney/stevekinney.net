---
title: Cloudflare Development Environments
description: 'Know where each binding keeps its local data, when local code reaches a real resource, and how to give a branch its own preview and database.'
---

Two agents in two worktrees both run the app and both add a task. Do they share a task store? It depends on where the data lives and on whether the configuration points at a real resource. Get it wrong and either two checkouts trip over each other or a test run writes to something Alex can see.

[Cloudflare Workers](cloudflare-workers.md) gives a branch three places for data: a simulation inside the checkout, a real resource reached from local code, and a deployed copy of the Worker with its own bindings. We met this at the deployment step, in [Separate development state from test state](cloudflare-wrangler.md#separate-development-state-from-test-state) and [Match the deployed revision](cloudflare-wrangler.md#match-the-deployed-revision).

![Two zones stepping down from left to right, Your machine and Cloudflare, with three numbered rows. Row one: pnpm run dev runs locally and writes to the simulation in .wrangler/state, all on your machine. Row two: a remote binding keeps code local but sends a red arrow, labeled remote: true, one binding, across into Cloudflare to the deployed resource, where writes are real. Row three: a deployed Preview runs on Cloudflare against whatever its bindings name.](assets/cloudflare-development-environments-three-places.svg)

## What runs on your machine

> [!NOTE] Cloudflare-specific: this whole page
> The general idea is a local emulator with state in the checkout, a deployed preview per branch, and a database copy per branch. On a hosted Node.js server that is a local database file, a staging deployment per branch, and a cloned database. For PostgreSQL, Redis, and containers, read [Isolating Databases and Backing Services](isolating-databases-and-backing-services.md) and [Containers and Isolation Levels](containers-and-isolation-levels.md).

[`workerd`](https://github.com/cloudflare/workerd) is the open source runtime that powers hosted Workers. [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) is the simulator that starts a local `workerd` process and supplies simulated bindings. Under `pnpm run dev`, the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/) in the scaffold's `vite.config.ts` starts them, and [`wrangler dev`](https://developers.cloudflare.com/workers/wrangler/commands/workers/#dev) does the same for a standalone Worker.

[D1](https://developers.cloudflare.com/d1/), [Durable Objects](https://developers.cloudflare.com/durable-objects/), [KV](https://developers.cloudflare.com/kv/), and [R2](https://developers.cloudflare.com/r2/) all have local simulations, and they start empty. [Workers AI](https://developers.cloudflare.com/workers-ai/) and [Vectorize](https://developers.cloudflare.com/vectorize/) do not, and only work through a remote connection. The [supported bindings table](https://developers.cloudflare.com/workers/local-development/bindings-per-env/) is the list to check. Miniflare is not a hardened sandbox: it separates data, not trust. See [blast radius](the-enforcement-ladder.md#blast-radius).

## Where local state lives

By default, both [Wrangler](https://developers.cloudflare.com/workers/wrangler/) and the Vite plugin write simulated data to `.wrangler/state` inside the project directory. In the scaffold, it holds a `v3` folder with one subfolder per service (`d1`, `do`, `kv`, `r2`, and a few more).

Because the path is relative to the checkout, two worktrees get two folders and share nothing, as [walking two Narrowleaf worktrees](worktrees.md#walk-two-narrowleaf-worktrees) shows. The trap is a shared path: point `persistState` or `--persist-to` at one directory outside the checkout and every worktree that uses it reads and writes the same data.

| Goal                               | How                                                               |
| ---------------------------------- | ----------------------------------------------------------------- |
| Move the state (Vite plugin)       | `cloudflare({ persistState: { path: "./my-custom-directory" } })` |
| Turn persistence off (Vite plugin) | `persistState: false`                                             |
| Move the state (Wrangler)          | `pnpm exec wrangler dev --persist-to <directory>` on every run    |
| Reset                              | Delete `.wrangler/state`, or one service's subfolder              |

Stop the dev server before deleting anything, and keep a custom folder in `.gitignore`. A test run's folder belongs under `.scratch/runs/`, which [giving a test run its own store](isolating-test-state.md#give-a-test-run-its-own-store) covers.

You fill local data through Wrangler, as in `pnpm exec wrangler d1 execute <database> --local --file <file>`. With a moved folder, add the same `--persist-to`. Durable Objects have no such command, so you fill them with a development route in your own code.

## Local or remote bindings

A **remote binding** is a binding marked `remote: true` in the Wrangler configuration. The Worker still runs locally, but calls such as `env.MY_KV.put()` go to the deployed resource instead of the simulation. Its writes are real, and Cloudflare's [D1 local development guide](https://developers.cloudflare.com/d1/best-practices/local-development/) says changes against a remote database cannot be undone.

| Mode                                   | Code runs     | Data lives                                   |
| -------------------------------------- | ------------- | -------------------------------------------- |
| `pnpm run dev`                         | Locally       | The simulation in `.wrangler/state`          |
| Same, with `remote: true` on a binding | Locally       | The deployed resource, for that binding only |
| A deployed Preview                     | On Cloudflare | Whatever the Preview's bindings name         |

D1, KV, and R2 support remote connections. Durable Objects do not, and a Queue producer keeps sending to the local queue even with `remote: true`. The Vite plugin's `remoteBindings` option defaults to on, and `wrangler dev --local` turns them all off.

The trap is a `remote: true` in the top-level configuration, which every worktree then inherits. I'd leave it out of the base file. If you need it, set it inside a named environment that points at a test resource and select that environment at startup, as the [local development documentation](https://developers.cloudflare.com/workers/local-development/#remote-bindings) shows with `CLOUDFLARE_ENV`.

## Give a branch its own preview

A **Worker Preview** is a deployed copy of your Worker for one branch. `pnpm exec wrangler preview --name narrowleaf-workshop-a` creates or updates one, and the name defaults to the current Git branch. Each has its own URL, variables, secrets, and bindings. It is in open beta and needs Wrangler 4.135.0 or later, which the scaffold's `^4.171.1` satisfies.

A Preview does not inherit production settings. You declare them in a `previews` block, which is required but may be empty, and the scaffold's file has none. Two bindings share data only when they name the same resource.

| Resource        | What a Preview gets                                                                           |
| --------------- | --------------------------------------------------------------------------------------------- |
| Durable Object  | Its own namespace and storage, automatically, deleted with the Preview                        |
| D1, KV, R2      | Nothing, until `previews` binds it; the same database ID as production means the same rows    |
| Service binding | The deployed Worker, never a Preview of it, so a copied production binding reaches production |
| Queue producer  | The queue it names, so naming a production queue lets production consume the messages         |

A Version URL, which every uploaded version gets from `wrangler versions upload` and from a plain `wrangler deploy` alike, runs with production resources, which is why Cloudflare says not to use it for branch testing. Preview URLs are public by default, so put [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) in front of one before it holds anything private.

If you chose a Durable Object per owner for the task store and reach the class through `ctx.exports`, a Preview needs no binding of its own. If your code reads it as `env.<name>`, declare that binding in `previews` too, or the Preview can fail with a 1101 error. If you chose D1, it needs the next section. [Pick the owner of the data](durable-objects-and-d1.md#pick-the-owner-of-the-data) is where that choice is made.

## Give a branch its own database

D1 has no branching. The nearest thing is to provision a database for the branch, apply the migrations, and copy rows in. The commands come from Wrangler's help and the D1 documentation:

```sh
pnpm exec wrangler d1 create narrowleaf-workshop-a
pnpm exec wrangler d1 migrations apply narrowleaf-workshop-a --remote
pnpm exec wrangler d1 export <source-database> --remote --no-schema \
  --output .scratch/seed.sql
pnpm exec wrangler d1 execute narrowleaf-workshop-a --remote \
  --file .scratch/seed.sql
```

Wrangler takes the database by name or binding, so the second command needs the new database in a configuration file first; `wrangler d1 create` can write it for you with `--update-config`. Copy the new database's ID into the `previews` binding for that branch, and apply migrations before you deploy the Preview. Cloudflare's [resources page](https://developers.cloudflare.com/workers/previews/resources/#d1-migrations) keeps a second configuration file just for migrations, passed with `--config`, so the migration target always matches the Preview's binding.

That page starts from one staging database that every Preview shares, and overrides the binding only on a branch that needs a database of its own. I'd start there too, and split a branch off when its migrations would break the others.

A running export blocks other requests to the source, and export is not supported for databases with virtual tables. A SQL statement is capped at 100,000 bytes, an import file at 5 GB, and the Free plan allows 10 databases per account. Copy from a database of fixtures such as "Organize a meetup", not from production. A production export puts Sam's real tasks in a branch database.

[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) is not branching. It restores a database in place to any minute in the last 7 days (Free) or 30 days (Paid), and the restore overwrites the database. `wrangler d1 time-travel` has only `info` and `restore` subcommands, and the documentation lists forking as a future feature.

## Clean up what the branch created

The `.wrangler` folder goes with the worktree. Everything else the branch made is remote, and each piece needs an owner. The documentation describes no expiry for a Preview or a database, only that the least recently deployed Preview is deleted when a limit is reached. [Leases and expiration](resource-lifecycle.md#leases-and-expiration) covers not depending on someone remembering.

```sh
name=narrowleaf-workshop-a
test -n "$name" || exit 1
pnpm exec wrangler preview delete --name "$name" --skip-confirmation
pnpm exec wrangler d1 delete "$name" --skip-confirmation
```

The `name=` line is the example. In a hook, derive the name from the branch the hook is handed, the way [the teardown script](resource-lifecycle.md#create-and-destroy-in-pairs) does, and let the guard stop a run with an empty name. Pass `--name` when you create a Preview too, since the default is the branch as Git spells it, which the identifier won't always match.

Deleting a Preview removes its deployments, its Durable Object namespace, and that state. A D1 database is a separate resource with its own command. `--skip-confirmation` answers the prompt that a hook cannot, which is why each command names one exact resource. Run both from whatever owns the branch: the worktree's removal hook, or a job that runs when the pull request closes, as [Cloudflare's example](https://developers.cloudflare.com/workers/previews/examples/#delete-closed-pull-request-previews) does.

The trap is deleting by pattern. A script that removes every database starting with `narrowleaf-` will also remove a shared one such as `narrowleaf-staging`. Delete the exact names you recorded at creation.
