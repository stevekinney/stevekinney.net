---
title: Isolating Databases and Backing Services
description: 'Give each worktree and each test run its own data in SQLite, PostgreSQL, PGlite, Neon, Redis, object storage, job queues, and local email.'
---

Narrowleaf keeps its data in Cloudflare's stores, and [Cloudflare Development Environments](cloudflare-development-environments.md) covers how each checkout gets its own copy. This page is for the reader whose app talks to something else: a database server, a cache, a queue. Two worktrees will happily point at the same one.

The fix is the same each time: put an identifier in the resource's name, and make removal a command that names exactly that resource. We use two identifiers in this course, both conventions rather than standards. The _worktree identifier_ is the repository name plus the sanitized branch name, such as `narrowleaf-workshop-a`, and lives as long as the checkout. The _run identifier_ adds eight random hexadecimal characters, such as `narrowleaf-workshop-a-3f9c2ab1`, and lives as long as one test run. [Make a fresh checkout runnable](worktrees.md#make-a-fresh-checkout-runnable) introduces them.

## Pick the unit of isolation

[Choose the smallest isolation boundary that holds](worktrees.md#choose-the-smallest-isolation-boundary-that-holds). For data, that is a file, database, prefix, or branch before a whole server. [Docker Compose](containers-and-isolation-levels.md#docker-compose-one-project-per-worktree) is the next step up, and [Every resource needs an owner](resource-lifecycle.md#every-resource-needs-an-owner) covers what to record so cleanup has an exact target.

| Store          | A worktree gets                               | A test run gets                   | Removed by            |
| -------------- | --------------------------------------------- | --------------------------------- | --------------------- |
| SQLite         | A file in the checkout                        | A copy in the run folder          | Deleting the file     |
| PostgreSQL     | A database named from the worktree identifier | One named from the run identifier | `dropdb` on that name |
| PGlite         | Usually nothing                               | An instance in the test process   | Closing it            |
| Neon           | A branch named from the worktree identifier   | A short-lived branch              | Deletion or expiry    |
| Redis          | A key prefix, or its own instance             | The run identifier as prefix      | Deleting that prefix  |
| Object storage | A prefix or bucket                            | A run-identifier prefix           | Deleting that prefix  |
| Job queue      | A queue name per identifier                   | The same, with the run identifier | Removing the queue    |
| Email          | A local catcher on its own ports              | A fresh catcher                   | Stopping it           |

Check whichever you pick with a negative test: a row, key, or message written from one checkout must be invisible from another. [Three levels of isolation](isolating-test-state.md#three-levels-of-isolation) says what each level protects against.

## SQLite, a file per checkout

[SQLite](https://sqlite.org/) is the easy case, because the database is a file and a checkout already owns its directory. Keep the development file inside the checkout, Git-ignored. A test run copies it or builds a new one from migrations.

To copy a live database, [`VACUUM INTO`](https://sqlite.org/lang_vacuum.html) writes a consistent snapshot to a new file. The target must not exist, or must be an empty file.

```sh
sqlite3 -readonly narrowleaf.db "VACUUM INTO '.scratch/runs/<run identifier>/test.db'"
```

Keep `-readonly`. Without it, a wrong path makes `sqlite3` create an empty database there and copy that, and the command still exits 0.

A plain file copy is riskier. SQLite's [documentation](https://sqlite.org/wal.html) says the `-wal` file must stay with the database when it is copied or moved, or committed transactions can be lost. For the same reason, delete a run's database together with its `-wal` and `-shm` files.

## PostgreSQL, a database per checkout

One [PostgreSQL](https://www.postgresql.org/) server can hold many databases. Give each checkout its own, named from the worktree identifier with underscores because a hyphen would need quoting: `narrowleaf_workshop_a`. A run's database appends the run's hex suffix.

PostgreSQL uses [at most 63 bytes of an identifier](https://www.postgresql.org/docs/current/sql-syntax-lexical.html) and truncates the rest, so two long branch names that differ only after that point can land on the same database. A copied `.env` gets there faster, because it points both checkouts at one database. Build the connection string from the identifier instead.

The limit covers the whole name, run suffix included, and the server truncates without failing. A worktree database name longer than 54 bytes starts losing its nine-byte run suffix. At 63 bytes the run's database name is the same as the checkout's, so dropping the run's database drops your development one. Have setup fail when the final name would pass 63 bytes.

Migrating a fresh database on every run gets slow as the schema grows. The faster route is a [template database](https://www.postgresql.org/docs/current/manage-ag-templatedbs.html): migrate one database once, then clone it. [`createdb`](https://www.postgresql.org/docs/current/app-createdb.html) takes the template with `-T`, and [`dropdb`](https://www.postgresql.org/docs/current/app-dropdb.html) with `--if-exists` makes teardown safe to run twice.

```sh
createdb -T narrowleaf_template narrowleaf_workshop_a
dropdb --if-exists narrowleaf_workshop_a
```

[`CREATE DATABASE`](https://www.postgresql.org/docs/current/sql-createdatabase.html) fails if any other session is connected to the template when the copy starts, so keep no client attached. Any user with `CREATEDB` can clone a database marked with `IS_TEMPLATE`. Otherwise only the owner and superusers can.

## PGlite, Postgres inside the test process

[PGlite](https://pglite.dev/) runs Postgres inside your JavaScript process, in memory or in a directory. No server, no port, nothing to clean up.

```ts
import { PGlite } from '@electric-sql/pglite';

const database = new PGlite();
await database.exec(schemaSql);
// run the test
await database.close();
```

Pass a directory path to `new PGlite()` to keep the data on disk. The [documentation](https://pglite.dev/docs/) says PGlite has a single exclusive connection, so it suits one test process. Use real PostgreSQL where extensions or settings matter.

## Neon, a branch per checkout

A [Neon](https://neon.com/) [branch](https://neon.com/docs/concepts/branch-your-backend) is a copy-on-write copy of its parent, so creating one does not depend on how much data there is. Name the branch from the worktree identifier and the owner is obvious. The commands are from Neon's [command line](https://neon.com/docs/cli/branches), `neon`.

```sh
neon branches create --name narrowleaf-workshop-a --expires-at <RFC 3339 timestamp>
neon connection-string narrowleaf-workshop-a
neon branches delete narrowleaf-workshop-a
```

`--expires-at` is what makes forgetting safe. [Expiration](https://neon.com/docs/guides/branch-expiration) takes an [RFC 3339](https://datatracker.ietf.org/doc/html/rfc3339) timestamp no more than 30 days out, and the deletion that follows is permanent. A branch that has children cannot be given an expiry, and you cannot create children from an expiring branch, so branch from the parent, not from a throwaway. The CLI and API set no expiry by default, so put it in the creation command. A checkout can outlive its 30 days, so when you come back to a worktree's branch, push the date out with `neon branches set-expiration`, or Neon deletes it. [Leases and expiration](resource-lifecycle.md#leases-and-expiration) generalizes the idea.

## Redis, a prefix or an instance

[Redis](https://redis.io/) gives three choices, and the first two each leave something shared.

![Three rows pair each Redis choice with what stays shared. A key prefix, keys starting with narrowleaf-workshop-a:, still shares the whole instance, so FLUSHALL clears every database. A numbered database, picked with SELECT and cleared with FLUSHDB, still shares one persistence file, and a forgotten SELECT lands in shared database zero. A separate instance has its own port and data, at the cost of a process, and isolates the flush and the persistence file.](assets/isolating-databases-and-backing-services-redis-three-choices.svg)

- **Key prefix**: every key starts with `narrowleaf-workshop-a:`. It is cheap, but the instance stays shared: `FLUSHALL` still [deletes every key in every database](https://redis.io/docs/latest/commands/flushall/), so one test's teardown can empty everyone's data.
- **Numbered database**: `SELECT` switches the connection to another [logical database](https://redis.io/docs/latest/commands/select/), and `FLUSHDB` then clears only that one. They share one persistence file, new connections start in database zero so a forgotten `SELECT` lands in the shared one, and Redis Cluster supports only database zero.
- **Separate instance**: its own port and its own data. It is the only choice that isolates the flush and the persistence file, at the cost of a process. [Let Docker choose the host port](containers-and-isolation-levels.md#let-docker-choose-the-host-port) covers starting it without picking a number.

My preference is a prefix for development, where nothing calls `FLUSHALL`, and an instance for any test run that does.

## Object storage, queues, and email

Object storage, such as [Amazon S3](https://aws.amazon.com/s3/), separates on the key. S3 treats a [prefix](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-prefixes.html) as a plain string at the start of a key, not a directory. So end it with a delimiter: deleting everything under `narrowleaf-workshop-1` would also take `narrowleaf-workshop-10/`, and `narrowleaf-workshop-1/` would not.

Queues have a worse trap. A worker started in one checkout [processes the jobs](https://docs.bullmq.io/guide/queues) in whatever queue it is connected to. Share a Redis and a queue name, and checkout B's worker runs checkout A's jobs. Put the identifier in the queue name, or use the library's own prefix option: [BullMQ](https://docs.bullmq.io/) offers `prefix` and [warns](https://docs.bullmq.io/guide/connections) that the [ioredis](https://github.com/redis/ioredis) `keyPrefix` option is not compatible with it.

[Mailpit](https://mailpit.axllent.org/) catches outgoing email locally. It listens for SMTP on `0.0.0.0:1025` and serves its web interface on `0.0.0.0:8025` by default, so two checkouts started with defaults collide on both. Give each its own pair with `--smtp` and `--listen`, derived from the branch the way [the port hash](worktrunk.md#set-up-and-tear-down-with-hooks) is.

```sh
mailpit --smtp 127.0.0.1:1126 --listen 127.0.0.1:8126
```

Those two numbers are an example for one checkout. Derive both from the branch, and treat a bind error in a second checkout as a hash collision to fix, not something to retry.

By default Mailpit keeps messages in a temporary file deleted when it exits, so a stopped catcher cleans up after itself.
