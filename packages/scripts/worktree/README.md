# Worktree lifecycle

Several checkouts of this repository can run at once: the main checkout, worktrees made with Worktrunk (`wt`), and the worktrees Claude Code and Codex create for agents. Each one installs its own dependencies, listens on its own ports, and runs its dev server as a Pueue task that any later session can inspect and stop.

- **Worktrunk** creates and removes worktrees. Its hooks in `.config/wt.toml` bootstrap a new checkout and stop its dev server before removal.
- **Pueue** owns the long-lived dev server, so it outlives the session that started it and is stopped by its task id, never by a command-name pattern.
- **Ports** are derived per checkout (`ports.ts`). The main checkout and CI keep the documented ones.

Portless is deliberately not used. It earns its place when an app needs a real origin (host-bound or `__Host-` cookies, passkeys, OAuth callbacks), and this site is static with no accounts or cookies, so a named host would only add a shared proxy to manage.

## Creating a worktree

```sh
wt switch --create <branch> --base origin/main
```

Worktrunk runs `bun packages/scripts/worktree/bootstrap.ts` first, which confirms the checkout is this repository, warns when the running Bun is not the pinned one, and runs `bun install --frozen-lockfile`. It starts no server and copies nothing from another checkout.

A worktree made any other way (Claude Code, Codex, `git worktree add`) gets no hook. Run `bun run worktree:bootstrap` in it before anything else, and `bun images:pull` if you will touch content images.

### Hook approval

Worktrunk refuses unapproved project hooks, and fails outright when it has no terminal to ask on. Approving them is the owner's decision: run `wt config approvals add` once per machine from a checkout that has `.config/wt.toml`, and again whenever a hook command changes. `wt config approvals list` shows the result. Automation never passes `--yes`; it runs `wt … --no-hooks` and calls the two scripts itself.

## Running the dev server

```sh
bun run dev:worktree start --wait   # build generated content, start Vite, return when it answers
bun run dev:worktree status         # stopped, queued, paused, stashed, starting, ready, failed, external, unavailable
bun run dev:worktree logs --lines 50
bun run dev:worktree stop
```

Each command takes `--json`. `start` adds one task to the `stevekinney-net-dev` Pueue group, which has no parallel limit, labelled from a hash of the checkout's real path; a task is this checkout's only when its label and working directory both match. The task runs `dev-server.ts`, one process that runs the four content builds `bun dev` depends on, then starts Vite directly with `--strictPort` and forwards SIGTERM, because neither `bun run` nor Turbo passes the signal on. The server records itself in `tmp/worktree/dev-server.json`, which `status` reads; nothing is known by its port number alone.

`stop` sends SIGTERM, waits 15 seconds, then uses Pueue's hard kill. With no task it signals nothing, and it refuses while a server it did not start still answers for this checkout, so removing a worktree never ends a server someone started by hand. It needs no Pueue daemon when there is nothing to stop.

`bun dev` still works in any checkout and uses the same derived port, but it is not a Pueue task, so nothing else can see or stop it.

Pueue stores the environment of `pueue add` in its state file. `start` unsets every variable whose name looks like a credential (`*_KEY`, `*TOKEN*`, `*SECRET*`, `*PASSWORD*`, `*CREDENTIAL*`) before adding the task. That includes `TURBO_TOKEN`, so the task's content builds use only the local Turbo cache. Never print raw `pueue status --json`; drop `envs` first with `jq 'del(.tasks[].envs)'`.

If Pueue's daemon is not running, `start` and `status` report `unavailable`. Start it with `pueued -d`.

## Ports

| Checkout                      | Vite dev server | Preview (Playwright) | Wrangler inspector |
| ----------------------------- | --------------- | -------------------- | ------------------ |
| Main checkout, or `CI` is set | 4444            | 4445                 | Wrangler's default |
| Linked worktree               | block start     | block start + 1      | block start + 2    |

A linked worktree's block is one of 400 ten-port blocks starting at 20000, picked from a hash of its real path. The range sits above the usual development defaults and below the ephemeral range, so neither a default nor a port the kernel hands out lands on one. Vite binds `127.0.0.1` with `strictPort`: on macOS `localhost` binds IPv6, where a second server on an IPv4 server's port starts without complaint. `PLAYWRIGHT_PORT` still overrides the preview port, and `PORT` overrides the dev server's: Claude Code's Browser pane sets it, because `.claude/launch.json` has `autoPort`, so the pane always attaches to the server it started rather than to another checkout's.

## Removing a worktree

```sh
wt remove <branch>
```

Worktrunk runs `dev.ts stop` first and aborts the removal if it refuses. Claude Code's own cleanup and the nightly `agent-disk-sweep` remove worktrees without this hook. Run `bun run dev:worktree stop` before removing one any other way; a task whose folder is gone still shows in `pueue status` and can be removed with `pueue remove <id>`.

## Tests

`bun test worktree/` from `packages/scripts` runs the unit tests: port blocks never overlap or hit a default, Pueue's JSON is read defensively, and the dev state machine runs against an in-memory daemon.
