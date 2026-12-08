---
title: Resource Lifecycle Management
description: 'Track who owns each port, process, database, and preview an agent creates, so cleanup has an exact target and shared resources stay safe.'
---

Agents create worktrees, dev servers, databases, previews, queued jobs, and caches faster than anyone removes them. Removal is the part nobody wires up, and the cleanup that hurts is the one that guesses: a pattern that matches too much, a process killed by name.

The fix is exact cleanup. Every resource carries its owner's name, every creation has a matching destruction, and anything that can outlive its owner expires on its own. [Cleanup is an ownership decision](worktrees.md#cleanup-is-an-ownership-decision) covers the worktree itself. This page covers everything the worktree created.

> [!NOTE] Cloudflare-specific: previews and remote databases
> The remote rows below are [Cloudflare](https://www.cloudflare.com/) Worker previews and [D1](https://developers.cloudflare.com/d1/) databases. The general idea is that anything created outside your machine needs an owner in its name and a deadline. On a hosted Node.js server, the same goes for a staging database or deployment.

## Every resource needs an owner

An owner is an identifier in the resource's name or metadata, so the resource says who made it without a list. The course defines two. The _worktree identifier_ (`narrowleaf-workshop-a`) lives as long as the checkout. The _run identifier_ (`narrowleaf-workshop-a-3f9c2ab1`) lives as long as one test run.

| Resource                                                 | Lives as long as | Where the owner appears                                                    |
| -------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------- |
| Local [PostgreSQL](https://www.postgresql.org/) database | The checkout     | Name `narrowleaf_workshop_a`, plus a comment `owner=narrowleaf-workshop-a` |
| Remote database or preview                               | The checkout     | Name `narrowleaf-workshop-a`                                               |
| [Neon](https://neon.com/) branch                         | The checkout     | Name `narrowleaf-workshop-a`, plus an expiry                               |
| Run folder                                               | One test run     | `.scratch/runs/narrowleaf-workshop-a-3f9c2ab1/`                            |

Where a resource supports labels or comments, write `owner=<identifier>`. PostgreSQL does: [`COMMENT ON DATABASE`](https://www.postgresql.org/docs/current/sql-comment.html) attaches a string you can read back later. Where it doesn't, the identifier goes in the name. Don't create a resource with no owner. You can't safely remove it.

## Create and destroy in pairs

Whatever setup creates, teardown removes, and both are written in the same change. [Worktrunk's hooks](https://worktrunk.dev/hook/) are the natural home: `pre-start` and `post-start` create, `pre-remove` runs in the worktree before deletion, and `post-remove` runs in the primary worktree afterward, where anything outside the checkout gets removed. See [Set up and tear down with hooks](worktrunk.md#set-up-and-tear-down-with-hooks).

Teardown must be safe to run twice, so every delete says "if exists": `dropdb --if-exists narrowleaf_workshop_a` reports no error when the database is already gone. It must also survive a setup that died halfway, so it derives its targets from the branch name, not from a file setup might never have written.

Setup runs inside the new worktree and can ask Git for that name. Teardown can't: in `post-remove`, `git branch --show-current` names the primary checkout's branch, so the script would delete the primary checkout's resources and leave the removed branch's behind. Worktrunk's `{{ branch }}` still names the removed branch, so pass it in:

```toml
[post-remove]
teardown = "sh scripts/teardown.sh {{ branch }}"
```

Worktrunk shell-escapes the value, so leave the quotes off. The hook runs the primary checkout's copy of the script, so a script that exists only on the removed branch won't be found. A detached worktree has no branch, and Worktrunk stops a hook that uses `{{ branch }}` there unless you guard it with `{% if branch %}`. The script refuses to run without a name:

```sh
branch=${1:?usage: teardown.sh <branch>}
export LC_ALL=C
identifier="narrowleaf-$(printf '%s' "$branch" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9' '-')"
database=$(printf '%s' "$identifier" | tr - _)
dropdb --if-exists "$database"
```

`feature/inbox-capture` gives `narrowleaf-feature-inbox-capture`, and the database `narrowleaf_feature_inbox_capture`. Lowercasing comes first, or `ENG-12` and `COR-12` would both become `narrowleaf-----12`. `LC_ALL=C` makes `tr` count bytes, so a branch named `café` gets the same identifier from a hook as from your terminal. The derivation loses detail, so `feature/inbox` and `feature-inbox` share one identifier: don't keep both. Use the same derivation in setup and teardown, because a mismatch is a leaked resource.

![Two panels compare how the post-remove hook learns the branch. On the left, asking Git with git branch --show-current names the primary checkout's branch, so teardown deletes the primary checkout's resources and leaves the removed branch's behind. On the right, passing the Worktrunk branch variable names the removed branch, and the script derives feature/inbox-capture into narrowleaf-feature-inbox-capture, then the database narrowleaf_feature_inbox_capture, and drops it.](assets/resource-lifecycle-teardown-needs-the-branch.svg)

## Stop processes and cancel jobs

Stop a checkout's processes when the checkout goes away, and only the ones it started. Never stop by name pattern: that takes out every other agent's server too.

Ask which process is listening on this checkout's own port:

```sh
lsof -nP -iTCP:"$port" -sTCP:LISTEN -t
```

The `-t` flag prints only process IDs and `-sTCP:LISTEN` keeps listeners. Better still, record the process ID when you start the process, because a port lookup can find a neighbour's server if two checkouts share one. Worktrunk can also tie a server to its worktree: [`wt step tether`](worktrunk.md#set-up-and-tear-down-with-hooks), a step it marks experimental, stops it when the worktree is removed.

Queued work needs the same. In [Pueue](https://github.com/Nukesor/pueue), `pueue kill` stops running tasks, and `pueue remove` deletes tasks from the list once they are no longer running. [Cancel what you queued](pueue.md#cancel-what-you-queued) has the details.

## Keep a registry only when you must

A registry is a file that lists what exists. It drifts: a person deletes a database by hand and the file keeps insisting. Now you have two sources of truth, and one is wrong.

Derive the list instead. `git worktree list --porcelain` lists every checkout and marks the ones whose folder is missing as `prunable`. The process table lists what runs. Reconcile against them: a resource whose owner is not on the list is an orphan.

A registry earns its place only for a resource nothing can enumerate. If you must keep one, make it one append-only file outside every checkout, and treat it as a hint to check against reality. A full environment registry is the large version, and [Think twice about the big ones](tools-you-might-build.md#think-twice-about-the-big-ones) says why I'd skip it.

## Find and collect orphans

An orphan is a resource whose owner no longer exists. A collector is a script with four rules: it's a dry run unless you ask otherwise, it prints each target and the reason, it removes only what carries an owner tag whose owner is gone, and it removes nothing when it can't list the owners.

![Two sources, git worktree list --porcelain and database owner tags, feed one comparison that runs for each database. A tag owner missing from the live list marks that database as an orphan. A database with no owner tag, such as narrowleaf_template, is skipped. A dry run prints each orphan first, then after you review it, a second run with --apply runs dropdb. A red band below lists three stops, a failed git worktree list, a detached worktree, and psql unable to connect, and any of them removes nothing.](assets/resource-lifecycle-orphan-collector.svg)

Here's the smallest useful one, for the databases above. It's a sketch. It assumes you run it inside the Narrowleaf repository, with your PostgreSQL connection settings in the environment.

```sh
#!/bin/sh
export LC_ALL=C
worktrees=$(git worktree list --porcelain) || exit 1
if printf '%s\n' "$worktrees" | grep -qx detached; then
  echo "a worktree is detached, so its owner is unknown" >&2; exit 1
fi
live=$(printf '%s\n' "$worktrees" | awk '/^branch /{ sub("refs/heads/", "", $2)
  name = tolower($2); gsub(/[^a-z0-9]/, "-", name); print "narrowleaf-" name }')
rows=$(psql -XAt -F ' ' -c "SELECT datname, shobj_description(oid, 'pg_database')
  FROM pg_database WHERE datname LIKE 'narrowleaf\_%'") || exit 1
printf '%s\n' "$rows" | while read -r name tag rest; do
  case $tag in owner=?*) owner=${tag#owner=} ;; *) continue ;; esac
  printf '%s\n' "$live" | grep -qxF "$owner" && continue
  echo "orphan: $name (owner $owner has no worktree)"
  if [ "$1" = --apply ]; then dropdb --if-exists "$name"; fi
done
```

Run it bare, read the list, then add `--apply`, a flag this sketch invents. The checks before the loop are the fourth rule. Outside a repository Git fails, and an empty list of owners would turn every tagged database into an orphan. A detached worktree has no `branch` line, whether it's in the middle of a rebase or checked out at a commit, so its database would look like an orphan too. If `psql` can't connect, the script stops instead of printing an empty list that reads as nothing to collect. Inside the wrong repository Git succeeds, and only the dry run shows you the mistake.

The `awk` line repeats teardown's derivation under the same `LC_ALL=C`. Change one without the other, and a live database looks like an orphan. Three more cases fool the script, and the dry run is where you catch them:

- Switch a worktree to another branch, and the first branch's database is listed.
- Delete a worktree's folder by hand, and it still counts as an owner until `git worktree prune` forgets it.
- Tag a run's database with the run identifier, and it's listed while the run is still going. Tag it with the worktree identifier.

The loop reads the first word of the comment, so a creation date can follow the owner tag.

I'd still reach for hooks first. A collector is the backstop for the day a hook didn't run. Add a schedule, a lock file, and a daemon, and you're building a second project, which is the position in [Send heavy work to a Sprite or CI](pueue.md#send-heavy-work-to-a-sprite-or-ci).

## Leases and expiration

Remote resources outlive the machine that made them. Give them a **lease**: a deadline after which the provider deletes them.

[Neon](https://neon.com/docs/guides/branch-expiration) supports this directly. A branch gets an expiration through `--expires-at` in the command line or `expires_at` in the API, no more than 30 days out, and the branch is deleted permanently when the time arrives. See [a branch per checkout](isolating-databases-and-backing-services.md#neon-a-branch-per-checkout).

Cloudflare's documentation describes no such setting for a Worker Preview or a D1 database, so [Clean up what the branch created](cloudflare-development-environments.md#clean-up-what-the-branch-created) deletes them from the worktree's removal hook or a job that runs when the pull request closes. For any store with no expiry setting, put the creation date in the name or comment, where a collector can read it.

## Retention and cache eviction

Keep an artifact until someone has read it. Evict a cache when it stops helping.

A passing run deletes its own folder. A failing run keeps it, because the trace is the point, and an age-based sweep removes old ones. [Keep artifacts apart](isolating-test-state.md#keep-artifacts-apart) shows where they go.

Caches are shared, so eviction is riskier than it looks. [`pnpm store prune`](https://pnpm.io/cli/store) removes packages no project on the system uses. The documentation says pruning isn't harmful, and that pnpm downloads a removed package again when a later install needs it. Run it by hand, never from a per-checkout hook: the store belongs to every checkout.

## Protect what is shared

The rule: a cleanup pattern never matches anything shared. The pnpm store, the main checkout's database, a template database, and production are each one careless prefix away from deletion.

The trap is a pattern like `narrowleaf-*`. It matches your branch databases and `narrowleaf-production`. A template database named `narrowleaf_template` fits the PostgreSQL pattern above too, but it has no owner comment, so the script skips it.

- **Match positively**: remove what carries your owner tag, not what lacks someone else's.
- **Delete one exact name**: `wrangler d1 delete <name>` asks for confirmation unless `-y` is passed, so never pass `-y` from a loop over a list you haven't read.
