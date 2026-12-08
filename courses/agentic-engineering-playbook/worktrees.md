---
title: Worktrees
description: 'A worktree gives each agent its own files and branch, but not its own ports, databases, secrets, or decisions. Where they break, and how to clean up safely.'
---

Run two agents in the same checkout and they'll step on each other's edits within minutes. The usual fix is a [Git worktree](https://git-scm.com/docs/git-worktree): an extra checkout of the same repository in its own directory, with its own files and branch. Nobody overwrites anybody.

That fix is narrower than it looks. Worktrees reduce file collisions. They do _not_ isolate services, ports, databases, secrets, or decisions. That gap is, by a wide margin, my largest source of agent friction: in two months, my worktree guard—a [hook](hooks.md) that blocks commands that would escape the agent's worktree—refused 465 of them. Claude Code has [its own isolation checks](https://code.claude.com/docs/en/worktrees#how-claude-code-enforces-isolation), which block file edits and Git commands aimed at the main checkout. A plain `cp` or shell redirect still gets through.

## What's shared and what isn't

| Separate per worktree | Shared through Git              | Shared outside Git          |
| --------------------- | ------------------------------- | --------------------------- |
| The working files     | Commits, branches, and tags     | Ports and databases         |
| The index             | Stashes                         | Caches and credentials      |
| `HEAD`                | Git configuration and Git hooks | Any `.env` files you copied |
|                       |                                 | Decisions                   |

A few consequences:

- **A branch belongs to one worktree**: Git refuses to check out the same branch twice. That's an ownership signal, not an annoyance.
- **`.git` is a file in a linked worktree**: Scripts should ask Git with `git rev-parse --show-toplevel` or `--git-common-dir` instead of assuming `.git` is a directory.
- **The stash is shared**: Automation that pops `stash@{0}` might pop another worktree's work.
- **`git config --local` changes every worktree**: There's one repository configuration file, unless you turn on `extensions.worktreeConfig` and write with `git config --worktree`.

Git handles exactly one boundary for you: who edits which files. Ports, databases, merging the changes back, and deciding when a worktree is safe to delete are your job.

## Things that will bite you

- **The base isn't what you think**: `isolation: worktree` (the setting that gives a subagent its own worktree) creates the worktree from your repository's default branch on the remote, not from the commit your session is on. Unpushed commits don't travel by default, and uncommitted changes never do. Commit the foundation _and_ set `worktree.baseRef` to `"head"` in your Claude Code settings.
- **Agent teams ignore frontmatter `isolation`**: A subagent that launches as a [teammate](agent-teams.md) runs in the main working directory, even when its definition says `isolation: worktree`. Passing `isolation` on the call itself keeps it an ordinary subagent in its own worktree. Don't assume teammates are isolated from each other.
- **A fresh checkout isn't a ready environment**: Ignored files don't come along. Install dependencies per worktree (share the download cache, but never symlink `node_modules`), and list the ignored files you need copied (like `.env`) in `.worktreeinclude`, a Claude Code file at the repository root. Run the project's own check before anyone edits anything.
- **Passing against the wrong server**: [Playwright](https://playwright.dev)'s `reuseExistingServer` will happily run your tests against a dev server from a _different_ worktree. Fixed host ports in [Docker Compose](https://docs.docker.com/compose/) collide the same way, and a copied `.env` points every worktree at the same database. Give each task its own server address, database, Compose project name, and browser context. Send builds and browser suites that exhaust the host to a disposable runner.

Write one negative isolation test, and aim it at something Git doesn't isolate: a database row or cache key written from worktree A must be invisible from worktree B.

## Make a fresh checkout runnable

I start with two tasks that can safely run together. Each gets a branch, a base commit, and an owner for the files and interfaces it can change. Give the checkout a stable identifier scoped to the repository and the worktree. Derive it from the repository name and the sanitized branch name: lowercase the branch, turn every character outside `a-z0-9` into a hyphen, and put the repository name in front, so `narrowleaf` on the branch `workshop-a` becomes `narrowleaf-workshop-a`. It then appears in a [hashed port](worktrunk.md#provision-what-git-ignores), the state folder, and the [database or Compose project name](isolating-databases-and-backing-services.md#pick-the-unit-of-isolation). The [URL](portless.md) is the exception. Portless builds its hostname from the branch, so this checkout's reads `workshop-a.narrowleaf.localhost`. Use a separate run identifier for resources that should disappear after one test. A branch name alone can collide across repositories, and two test runs can overlap in the same checkout.

![A task and base commit at the top splits into two parallel lanes, Worktree A and Worktree B. Each lane holds its own server with development data, and its own disposable test run. A bracket under both lanes joins them to one shared band holding the deterministic task cache and the CI check of the candidate revision. The cache holds immutable inputs and deterministic outputs; CI checks the revision you will actually merge.](assets/worktrees-parallel-lanes.svg)

From the repository, fetch the base and create each checkout on its own branch. These are [Worktrunk](worktrunk.md) commands, and the next lesson installs it. Here the two tasks own separate parts of an inbox. Use your harness's assigned worktree directory if it manages checkouts for you.

```sh
git fetch origin main
wt switch --create inbox-empty-state --base origin/main
wt switch --create inbox-keyboard-navigation --base origin/main
wt list
```

If you run these to try them, remove both again with `wt remove inbox-empty-state inbox-keyboard-navigation`. The [walk](#walk-two-narrowleaf-worktrees) at the end of this page counts checkouts.

Use a pinned runtime and package manager, a committed lockfile, and the same install command in each checkout. In a monorepo, declare package dependencies explicitly so both the task runner and a new agent can tell what imports what. Share the package download store and deterministic build outputs. Give every checkout its own installed workspace links and generated state.

For one service, let the operating system allocate a port if the framework supports it. If you need a stable origin for cookies, [a passkey](sign-in-and-authorization.md#enroll-a-passkey), an OAuth callback, or a browser test, [Portless](portless.md) gives the server a named local URL. Portless can include the branch name automatically. Pass the resulting URL into the test runner and check that the server is ready. For multiple services, [Docker Compose](https://docs.docker.com/compose/) can group networks and volumes under a per-worktree project name. Host port mappings still need to be unique. Worktrunk can run [setup and teardown as hooks](worktrunk.md#set-up-and-tear-down-with-hooks), so the install and the cleanup stop depending on anyone's memory.

A fresh agent should be able to discover the checkout root, base revision, service URL, state directory, and validation command from the repository's normal setup output. [Walk two Narrowleaf worktrees](#walk-two-narrowleaf-worktrees) proves that, one resource at a time.

## What each checkout installs, generates, and keeps

A fresh checkout starts with tracked files and nothing else. Three kinds of file decide whether it runs.

Installed files come from the package manager. pnpm keeps one [content-addressable store](https://pnpm.io/motivation) per machine, and every checkout's `node_modules` links into it with hard links rather than copying. A second `pnpm install` in a new worktree is fast because the packages are already there. Each checkout still has its own [`node_modules` layout](https://pnpm.io/symlinked-node-modules-structure), so two branches can hold different dependency versions without touching each other. `pnpm store path` prints where the store lives.

Generated files come from the framework and the Cloudflare tooling. The scaffold's `.gitignore` lists them: `/.react-router/`, `/build/`, `*.tsbuildinfo`, `.mf`, `.wrangler`, and `worker-configuration.d.ts`. The trap is a stale type file after a branch switch: `worker-configuration.d.ts` comes from [`wrangler types`](https://developers.cloudflare.com/workers/wrangler/commands/general/), so a branch that adds a binding leaves the old types in place until you regenerate them. `pnpm run cf-typegen` does that, and `pnpm run typecheck` runs it first. Run `pnpm run typecheck` as your first command after switching branches, not your last.

> [!NOTE] Cloudflare-specific: generated binding types
> Types generated from configuration go stale when it changes. On a hosted Node.js server, the equivalent is any generated client or schema types.

Settings are the files Git ignores on purpose: `.dev.vars` and `.env`. A new checkout starts without them, so it starts without any value that needs a secret. Provision them from a [hook](worktrunk.md#provision-what-git-ignores), copying from the primary worktree, from an example file you commit, or from your secret manager. The scaffold's `.gitignore` already lets `.dev.vars.example` and `.env.example` through, but the scaffold ships neither. The [sign-in build](sign-in-and-authorization.md#hand-the-build-to-a-worker) added `.dev.vars.example`, and any other example file is yours to write. Never commit the real ones.

Logs and test output belong in the checkout's own `.scratch` folder, which you add to `.gitignore`. Two checkouts writing one shared log file overwrite each other's evidence.

## Choose the smallest isolation boundary that holds

| What you need to isolate                                                    | A starting point                                                                                                                           | When to go further                                                                          |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| [One embedded database](isolating-databases-and-backing-services.md)        | A separate [SQLite](https://sqlite.org/) file per checkout and a throwaway file per test run                                               | Test upgrade paths against an older fixture when the schema changes                         |
| [Bindings in a Workers application](cloudflare-development-environments.md) | [Wrangler and Miniflare](cloudflare-wrangler.md#separate-development-state-from-test-state) with separate local development and test state | Give remote previews independent resources when you need real platform behavior             |
| [Toolchain and system packages](containers-and-isolation-levels.md)         | A toolchain pin, optionally managed by [mise](https://mise.jdx.dev/)                                                                       | Use [Development Containers](https://containers.dev/) when OS dependencies need consistency |
| Host load or code that needs a sandbox                                      | Focused checks locally and disposable [CI runners](github-actions-for-agents.md#choose-what-to-run-at-each-boundary) for heavy work        | Add tighter process, credential, and network boundaries based on what the code may reach    |

A container that shares host credentials still has those credentials. Pick the boundary based on what the process must be unable to reach.

In this course, [pnpm](https://pnpm.io/) manages the workspace and [Vite](https://vite.dev/) serves [React Router 8](https://reactrouter.com/). Give each checkout its own [URL](portless.md) and [local Worker state](cloudflare-wrangler.md#separate-development-state-from-test-state).

## Walk two Narrowleaf worktrees

Two agents, one machine, and a list nobody wrote down: an application port, a debugger port, a local state folder, a scratch directory, and a browser test that quietly attaches to the other checkout's server. Before you start both, name what each checkout has to own. Anything two checkouts share is a collision waiting for a busy afternoon.

![A grid with two columns, Agent A and Agent B, and four rows of things each agent owns. Files and branch come from Worktrunk, a browser address from Portless, local state in a dot wrangler state folder inside each project directory, and a test run with its own server, port and folder from the test configuration. Below the grid, one red bar spans both agents: same CPU, memory and disk. Pueue queues focused checks, and heavy suites go to CI or a Sprite.](assets/worktrees-two-agents-one-laptop.svg)

| Resource           | What makes it separate                                                             | Where it comes from                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Application URL    | A name that includes the branch, such as `https://workshop-a.narrowleaf.localhost` | [Portless](portless.md#run-the-app-through-portless)                                                                           |
| Inspector port     | A different number in each checkout                                                | The `inspectorPort` option of the Cloudflare Vite plugin, set per checkout ([why](portless.md#the-inspector-port-is-separate)) |
| Local storage      | A state folder inside the checkout                                                 | `.wrangler/state` by default; `persistState` moves it                                                                          |
| Scratch paths      | A Git-ignored folder inside the checkout for test output and screenshots           | Created by the start hook                                                                                                      |
| Browser test state | Its own server, its own port, its own state folder, deleted after the run          | The test configuration ([how](portless.md#give-browser-tests-their-own-state))                                                 |

> [!NOTE] Cloudflare-specific: local binding state lives in the project
> The Cloudflare tooling writes simulated binding data under `.wrangler/state` in the project directory, so each checkout gets its own copy without being asked. The general idea is that a local store's path should be relative to the checkout or derived from the branch. On a hosted Node.js server with a local database file or a Docker volume, a shared absolute path or a shared Compose project name is the collision.

Now the walk. Its commands come from the next two lessons, [Worktrunk](worktrunk.md) and [Portless](portless.md), so read those before you run it. It needs the Inbox from the earlier steps, a committed lockfile, one focused browser spec that already passes, and the per-checkout inspector setting from [Portless](portless.md#the-inspector-port-is-separate). All of it has to be on the remote first, because `--base origin/main` builds a checkout from what `origin/main` has, not from your working tree. That includes what the two lessons add: `.config/wt.toml`, `.worktreeinclude`, the `.gitignore` line, the `dev` script and the lockfile, and the code that reads the inspector setting. Both checkouts run in the default mode, as the [seeded development user](seeded-development-user.md), so neither needs a passkey.

| Step                                                                                                                   | What you should see                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Commit what Worktrunk and Portless added, then run `git push origin main`                                              | `git status --short` prints nothing, and `git rev-parse main origin/main` prints the same commit twice                          |
| Create `workshop-a` and `workshop-b` with `wt switch --create <branch> --base origin/main`, then start the app in each | Two different URLs, and two different inspector ports (see the check in [Portless](portless.md#the-inspector-port-is-separate)) |
| In A, add "Worktree A venue notes". In B, add "Worktree B attendee list". Reload both                                  | A shows only the venue notes. B shows only the attendee list                                                                    |
| In A, run one focused browser spec while both servers stay up                                                          | The spec passes. A's list still has its task, and B has not changed                                                             |
| Stop A's servers, then [remove A](worktrunk.md#remove-one-and-check-the-other)                                         | B still answers at its URL, still lists the attendee list after a reload, and A's URL and inspector port are gone               |

If both lists show both tasks, something is shared. Compare the two URLs, the two launch commands, and the two state folders, in that order.

## Prove isolation and manage capacity

The walk above is the proof. Keep a note of which resources each checkout owns, so cleanup has an exact target. [Worktrunk's lifecycle hooks](worktrunk.md#set-up-and-tear-down-with-hooks) can automate setup and cleanup once those steps are understood.

Port allocation and data isolation still leave both worktrees sharing the same machine. When two checks pass alone and fail together, first compare their toolchain, state, and host load. Use [Pueue](pueue.md) to let focused local checks take turns and use hosted CI or a [Sprite](https://fly.io/sprites/) for a full browser suite or expensive build. Retrying under the same load tells you much less than one controlled run.

## Reuse work across checkouts

Start by timing your plain repository scripts. In a multi-package project, [Turborepo](https://turborepo.dev/docs/crafting-your-repository/caching) can order tasks from a dependency graph and reuse outputs from tasks with matching inputs. A [remote cache](https://turborepo.dev/docs/core-concepts/remote-caching) carries that reuse across checkouts and into CI, and [Turboflare](https://github.com/stevekinney/turboflare) is one you can host yourself on Cloudflare Workers and R2. Each step adds configuration the team has to keep correct.

Share immutable inputs and deterministic outputs. Give mutable state, temporary directories, test seeds, and background queue consumers their own identities. Measure cold and warm runs separately, and move heavy work off the workstation when parallel jobs run out of memory or CPU.

## Worktrees and parallel agents

[Claude Code](https://code.claude.com/docs/en/overview), [Codex](https://learn.chatgpt.com/docs/codex/cli), [Cursor](https://cursor.com), and [GitHub Copilot](https://github.com/features/copilot) all have worktree modes. They differ on where worktrees live, what they're based on, and how cleanup works. Claude Code [puts them in `.claude/worktrees/`](https://code.claude.com/docs/en/worktrees) on a new branch cut from the remote's default branch. Codex, in the ChatGPT desktop app, [puts them under `$CODEX_HOME/worktrees`](https://learn.chatgpt.com/docs/environments/git-worktrees) in a detached `HEAD`, based on a branch you pick. Check your tool's defaults before you trust them.

Worktrees don't make conflicts go away. They move them to merge time. [In one study](https://arxiv.org/abs/2607.04697), pull requests that were open at the same time and came from two _different_ agent tools conflicted 41.7% of the time when merged. Pairs from the same tool, which is what you get when you run several copies of one agent, still conflicted 19.8% of the time. So partition by ownership before you start any agents. If you can write down who owns what up front, the branches will probably merge cleanly. If you can't, overlapping ownership at least shows up as a visible merge conflict instead of two agents silently overwriting each other.

Then integrate serially and run the appropriate checks on each combined revision. [GitHub Actions for Agents](github-actions-for-agents.md#prove-the-revision-you-will-merge) covers how to check the candidate you will actually merge. `git merge-tree --write-tree origin/main <branch>` predicts conflicts before each merge without touching your working tree: exit status 1 means it found some. Branches that pass alone can fail together, so when a merge breaks a check, stop and report the branch and the check. If two workers produced competing solutions, pick one; don't blend them.

Anthropic [suggests three to five parallel sessions](https://support.claude.com/en/articles/14554000-claude-code-power-user-tips). The real limit isn't Git, though. It's how much you can review, for reasons covered in [You are a load-sensitive component](verification-and-evidence.md#you-are-a-load-sensitive-component).

## Cleanup is an ownership decision

Deleting a worktree feels like housekeeping. It's actually a judgment that nobody still needs what's in there.

- **Age is not evidence of abandonment**: `git rev-list --count HEAD --not --remotes` tells you whether a worktree has commits that are absent from your local remote-tracking refs. Fetch before relying on that comparison. Dirty or unpushed means don't delete.
- **A clean `git status` isn't safe either**: `git worktree remove` deletes ignored files, like a local SQLite database, without asking.
- **Squash merges lie**: `git merge-base --is-ancestor` says the work never landed, because the original commits never become ancestors of `main`.
- **Let the model classify, and let a script delete**: The model is good at sorting worktrees into "obviously done" and "ask a human." A dry-run-by-default script you've read should do the `rm`.

The safe order: stop the task's processes and check status, including ignored files. Confirm the work landed, or preserve it with a push or [`git bundle`](https://git-scm.com/docs/git-bundle), and copy out any ignored files you need. Then run `git worktree remove` _without_ `--force`, and `git branch -d` as a separate step. If Git refuses because the worktree is locked, don't reach for `--force`: Claude Code [locks the worktrees it creates](https://code.claude.com/docs/en/worktrees#worktree-locks-and-manual-removal) for subagents and background sessions while they run. Confirm nothing is still running in there, then `git worktree unlock`. Never `rm -rf` a worktree or rename its folder by hand: use `git worktree move`, and `git worktree list --porcelain -z` when a script needs to read the list.

When a checkout also owns external resources, have setup print their identifiers. Stop its processes, release its local route, and delete only the disposable databases, volumes, or previews that setup tied to that checkout. Make cleanup safe to retry. Use provider expiration for things a crashed process can leave behind, and verify a sibling checkout still responds after cleanup.

![Six numbered steps in two rows. The top row, set up and work, creates the checkout, initializes its resources and runs the project's own check, then validates. The bottom row, clean up, stops the checkout's processes in teal, preserves the work, and only then, marked in red, deletes what setup tied to the checkout and removes it without force. A bent arrow carries the reader from step three to step four.](assets/worktrees-checkout-lifecycle.svg)

Next, [Worktrunk](worktrunk.md) turns creating and removing these checkouts into one command each, and [Portless](portless.md) gives each one its own URL.
