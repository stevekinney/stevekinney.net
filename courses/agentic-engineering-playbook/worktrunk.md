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

After the branch is merged, check `git status --short` in the worktree and stop any server or job still using it. From another checkout, remove it with `wt remove --no-delete-branch inbox-capture`. Run `wt list` again to confirm the directory dropped out of the list. The flag keeps the branch available if you need to revisit the commit.

## Set up and tear down with hooks

A fresh checkout is not a ready one, and a removed checkout can leave things running. [Worktrunk hooks](https://worktrunk.dev/hook/) put both chores in `.config/wt.toml` at the repository root, where the whole team shares them. Worktrunk asks you to approve a project's hooks the first time they run.

![A vertical timeline. The command wt switch --create creates the worktree. Inside the worktree, pre-start runs once and blocks, then post-start runs in the background, then work happens. Running wt remove fires pre-remove, which stops this checkout's servers and aborts the removal if it fails. Then the worktree is deleted. Last, post-remove runs in the primary worktree and cleans up outside resources tied to the branch.](assets/worktrunk-four-hooks.svg)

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
- **`post-remove`**: runs in the primary worktree afterward, for anything outside the checkout tied to this branch. Git answers for the primary checkout there, so [pass the removed branch's name in](resource-lifecycle.md#create-and-destroy-in-pairs).

Hand the agent the stop half, because it is the half people forget:

```text
Write a stop command for this checkout's development server and test server. It
must stop only processes started from this checkout, exit successfully when
nothing is running, and print what it stopped. Wire it into the pre-remove hook
in .config/wt.toml.
```

Test a hook on a throwaway branch before you trust it.

Worktrunk can also tie a process to its worktree, in a step it marks experimental. [`wt step tether -- <command>`](https://worktrunk.dev/step/) runs a command without a shell and, when the worktree is removed, even by another tool, sends its process group SIGTERM and then SIGKILL. A tethered server needs no `pre-remove` stop hook.

## Provision what Git ignores

A new worktree lacks what Git ignores, like `.dev.vars`, Narrowleaf's local secrets file. [`wt step copy-ignored`](https://worktrunk.dev/step/) copies Git-ignored files from the primary worktree into the current one and skips files that already exist. By default it copies _every_ Git-ignored file, except version-control metadata. A `.worktreeinclude` file with Git-ignore-style patterns narrows that to files that are both ignored and matched, and `--require-include` makes the step copy nothing unless that file exists. The [checkout lesson](worktrees.md#what-each-checkout-installs-generates-and-keeps) covers what else a checkout keeps.

> [!NOTE] Cloudflare-specific: `.dev.vars`
> [Wrangler](https://developers.cloudflare.com/workers/wrangler/) reads local secrets from it. Elsewhere, use whatever untracked file holds local settings, such as `.env`.

Name the file to copy in `.worktreeinclude`:

```text
.dev.vars
```

Add the step to the `[post-start]` table from the example above:

```toml
[post-start]
scratch = "mkdir -p .scratch"
secrets = "wt step copy-ignored --require-include"
```

Hooks can derive per-worktree values from the branch with [template variables](https://worktrunk.dev/hook/) such as `{{ branch }}` and `{{ worktree_path }}` and filters such as `sanitize`, `sanitize_db` (a database-safe name), and `hash_port`. See [provisioning you can run twice](agent-ready-development-environments.md#provisioning-and-teardown-you-can-run-twice).

| Step                                                             | What you should see                        |
| ---------------------------------------------------------------- | ------------------------------------------ |
| `wt switch --create copy-check`                                  | A new checkout                             |
| `test -f .dev.vars && echo present`, after `post-start` finishes | `present`, if the primary worktree has one |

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

Next, [Portless](portless.md) gives each checkout its own URL.
