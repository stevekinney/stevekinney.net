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
