---
title: Worktrunk
description: 'Give an agent its own Git checkout, confirm where it is working, and clean up after the change lands.'
---

When I hand an agent a task, I want to give it a directory as well as a branch. A [Git worktree](worktrees.md) gives that branch its own working directory. [Worktrunk](https://worktrunk.dev/) lets you find and switch between those directories by branch name.

## Create and inspect a worktree

Follow [Worktrunk's installation instructions](https://worktrunk.dev/#install). In an interactive shell, run `wt config shell install` and restart your shell so `wt switch` can change your working directory.

From your existing checkout, create a branch and its worktree from the latest remote main:

```sh
git fetch origin main
wt switch --create inbox-capture --base origin/main
git branch --show-current
git rev-parse --show-toplevel
pnpm install --frozen-lockfile
```

You should see `inbox-capture` and a checkout path different from the one you started in. Point the agent at that path. Run the [pnpm](https://pnpm.io/) install from the workspace root after the project has a committed lockfile. Give the checkout a [Portless URL](portless.md) if the agent needs to open the app.

## Return to a checkout and clean it up

Run `wt list` to see each worktree's branch and location. Run `wt switch inbox-capture` to return to the checkout, or `wt switch -` to return to the worktree you were just in.

After the pull request lands, check `git status --short` in the worktree and stop any server or job still using it. From another checkout, remove it with `wt remove --no-delete-branch inbox-capture`. Run `wt list` again to confirm the directory dropped out of the list. The flag keeps the branch available if you need to revisit the commit.

## Set up and tear down with hooks

A fresh checkout is not a ready one, and a removed checkout can leave things running. [Worktrunk hooks](https://worktrunk.dev/hook/) put both chores in `.config/wt.toml` at the repository root, where the whole team shares them. Worktrunk asks you to approve a project's hooks the first time they run.

A start configuration for Narrowleaf, with the string form for the install and the named-table form for a scratch folder:

```toml
pre-start = "pnpm install --frozen-lockfile"

[post-start]
scratch = "mkdir -p .scratch"
```

Add `.scratch` to `.gitignore` in the same change, and drop the manual install line from the [first section](#create-and-inspect-a-worktree), since the hook now runs it. What belongs where:

- **`pre-start`**: runs once in the new worktree and blocks until it finishes. Install dependencies here; the scaffold's `postinstall` script runs `wrangler types` too.
- **`post-start`**: runs in the background, for per-checkout chores nobody waits on. Its `hash_port` filter turns a branch name into a port from 10000 to 19999, one way to pick an [inspector port](portless.md#the-inspector-port-is-separate).
- **`pre-remove`**: runs inside the worktree before deletion. Stop what this checkout started: its development and test servers. A failure aborts the removal, so succeed when nothing is running.
- **`post-remove`**: runs in the primary worktree afterward, for anything outside the checkout tied to this branch.

Hand the agent the stop half, because it is the half people forget:

```text
Write a stop command for this checkout's development server and test server. It
must stop only processes started from this checkout, exit successfully when
nothing is running, and print what it stopped. Wire it into the pre-remove hook
in .config/wt.toml.
```

Test a hook on a throwaway branch before you trust it.

## Remove one and check the other

This is the last step of the [two-worktree walk](worktrees.md#walk-two-narrowleaf-worktrees). With `workshop-a` and `workshop-b` both running, stop A's servers (the `pre-remove` hook does it if you wrote one), then remove A from anywhere:

```sh
wt remove --foreground --no-delete-branch workshop-a
wt list
```

Removal normally runs in the background, so `--foreground` makes the check wait for it.

| Check                   | What you should see                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `wt list`               | Only `workshop-b` and the main checkout                                                         |
| B's URL, after a reload | The page loads and still lists "Worktree B attendee list"                                       |
| A's URL                 | It no longer serves Narrowleaf                                                                  |
| A's inspector port      | Nothing listens on it (the [`lsof` check](portless.md#the-inspector-port-is-separate) shows it) |

If B broke, the checkouts shared something the walk did not name. Start with the state folder: removal deleted A's ignored files, including its local task store, so nothing of B's should have lived there.
