---
title: GitHub Actions for Agents
description: 'Run the same checks locally and in GitHub Actions, explain why each job ran, read a red run against its pinned base, and keep cached work apart from evidence.'
---

Three agents push three changes in ten minutes. Each branch passes locally, two touch the same package, and one changes how the tests are selected. Which revision are you about to merge, and what did anyone actually test?

Here's what follows. A job goes red, nobody can say why that job ran for this change, so somebody presses rerun until it turns green. A setup you can't explain can't tell you what its green means. The goal is a CI setup where every job has a reason you can read, and every red result gets compared against something before anyone retries it.

I'd start with [GitHub Actions](https://docs.github.com/en/actions) when the repository lives on GitHub. Keep the knowledge of how to build and test the application in the repository's normal commands, so you can take a failing command out of a job log and run it in a [fresh worktree](worktrees.md).

## Choose what to run at each boundary

| Boundary     | Start here                                                                                       | Evidence to keep                                           |
| ------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Local edit   | Focused lint, types, and tests                                                                   | Command, result, and affected behavior                     |
| Pull request | Static checks, affected unit and integration tests, and build                                    | Selected and skipped work, checkout revision, and failures |
| Scheduled    | Broad browser coverage, flaky-test detection, and an uncached run when cache correctness matters | Failure details and any regression missed by selection     |
| Release      | Verified build, migration checks when applicable, and a deployed smoke test                      | Artifact or deployment identity and observed behavior      |

Narrowleaf is pre-1.0, so the pull request lane stays fast: static checks, the unit and integration tests for what changed, and the build. The browser matrix runs on a schedule, on a disposable runner and off your laptop. That only works if somebody owns the scheduled result, so put a name next to reading it the next morning.

Give untrusted changes disposable [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) and read-only permissions, and reserve deployment credentials for protected jobs. GitHub's [secure use guide](https://docs.github.com/en/actions/reference/security/secure-use) covers pinning third-party actions to commit SHAs.

## Use one selector

Write the test-selection logic once and use it locally and in pull request CI. An import graph alone misses files that tests open by path or discover via a glob, and shared configuration, lockfiles, fixtures, and generated inputs can also affect a task. If the comparison base or dependency graph is uncertain, run the broader check and say why.

The selector takes a base revision and a candidate revision and prints the changed paths, the selected tasks, and the reason for each. Its first step is plain Git:

```sh
git diff --name-only "$BASE_SHA" "$CANDIDATE_SHA"
```

Have the selector require both revisions to be non-empty and present in the checkout, which on a shallow clone means fetching more history first. If `git diff` exits non-zero, run the full set. Its empty output doesn't mean nothing changed.

## What Narrowleaf selects

Before anyone opens a workflow file, predict what the selector does for three changes. Make three disposable branches from one base: one edits a Markdown note, one edits the code that saves a task or the fixture it reads, and one edits shared configuration.

| Change                                                                 | What it should select                                                                                                 | Distrust the plan if                                                      |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A Markdown note                                                        | Whatever documentation checks the repository has, which may be none, and a stated reason the app checks were left out | It runs the whole app suite, or omits the checks without saying why       |
| The save path or its fixture                                           | Types, unit and integration tests including the [persistence check](persistence-check.md), and the build              | The changed file is listed and the persistence check is absent            |
| `pnpm-lock.yaml`, `package.json`, `vite.config.ts` or `wrangler.jsonc` | Everything the app consumes: types, tests, and the build                                                              | It considers only package directory names, so a root file selects nothing |

> [!NOTE] Cloudflare-specific: wrangler.jsonc counts as shared configuration
> A Worker's `wrangler.jsonc` decides which bindings and entry point the app runs with, so a change to it can break the app without touching a source file. On another platform the same role belongs to the deployment manifest, the server's environment configuration, or the container definition. List whichever file decides how your app runs as a shared input.

The persistence row is the dangerous one. A plan that lists the changed file and leaves out the check that would catch its failure is a very convincing green. Hand the agent this prompt and read its output for all three branches before it proposes a workflow run:

```text
Inspect the repository's affected-check selector, or wire the smallest one
needed for this demonstration. Use the same selection locally and in GitHub
Actions. Its inputs are a comparison base and a candidate revision. Print the
changed paths, the selected tasks, and why each was selected.

A documentation change uses its own checks. A change to persistence, shared
configuration, the lockfile, or a shared input widens selection wherever it
affects the app. If the base is missing or unreliable, run the conservative set
and report why. Show the selection for all three demo branches before proposing
a workflow run, and use the repository's actual package scripts.
```

Read the save-path plan first. In four dry runs of that prompt, the agent left both browser specs out of every plan and said why: the prompt asks for the repository's actual package scripts, and no script runs a browser spec. That's the dangerous row. If your plan does the same, send this:

```text
The plan for the save-path branch leaves out the browser specs, because neither
one has a package script. Give each a script of its own. Select the persistence
check, the spec that captures a task and reloads, whenever the save path, a
migration, or the test setup changes. Select the sign-in spec whenever sign-in,
sessions, the owner resolver, a migration, or the test setup changes. Shared
configuration and the lockfile select both. Show me the selection for the three
branches again, and for a change to the session code.
```

Now the save-path branch should select the persistence check and leave the sign-in spec out, the shared-configuration branch should select both, and the session change should bring the sign-in spec in.

Once the validation workflow below has run, compare the local plan with the hosted job's plan, writing down the base, tested revision, changed paths, and selected tasks on each side. A hosted pull request run may check out a merge commit rather than the branch head, so the tested revision is the likeliest difference. The checkout step's log says which: its `HEAD is now at` line names either the branch's own commit or a merge commit and the two commits it joined. If the lists differ, inspect the base and the task's input list before you change either side. The fix is usually to make both read the same input. If a scheduled run finds a failure the selector missed, replay those revisions and fix the selector.

## Read a red run against its pinned base

A red run says nothing about your change until you know whether the base would have produced it too. Pressing rerun doesn't answer that. It adds load and, sooner or later, a green you can't explain.

So before anyone retries, run the same check on the candidate and on its exact base commit. Use the base SHA, not the branch name, because the branch may have moved or already contain a fix. Give both runs the same toolchain, fixture, and selection, and run them at the same time so they see the same load. In CI, a second job can check out the base with the [checkout action's `ref` input](https://github.com/actions/checkout). Locally, use a second worktree at that SHA.

![A flow from top to bottom. A red run, which you must not simply rerun, leads into a group holding two cards side by side: the candidate and the exact base commit by SHA. The group says both get the same toolchain, fixture and selection, at the same time. Each run gets its own receipt. Four outcomes follow once the inputs are checked: inputs differ means nothing is decided, so fix the comparison; fails with base passing means the change owns it; same assertion fails means baseline; both pass means compare fixtures and keep the issue open.](assets/github-actions-for-agents-red-run-against-pinned-base.svg)

The red run to practice on comes from the next section, where one pull request fails on purpose, and `gh run list --workflow Validation` shows its ID. Both SHAs are already in that run's log, because the selector printed its base and its candidate. `gh run view "$RUN_ID" --log-failed` shows only the failed step, which is where the assertion is. The selector's lines are in the full log, from `gh run view "$RUN_ID" --log`.

```text
Identify the failing assertion or setup step, the command, the candidate
revision, the pinned base, the toolchain, and the fixture. Run the same check on
each revision with equivalent inputs and report both observed results with the
output cited. If the environments differed or either result is unresolved, say
so. Suggest one next action from the evidence.
```

Keep a receipt for each run so somebody who wasn't there can replay it:

```text
Candidate and base revisions
Command, selection, and fixture
Toolchain and execution environment
Exit status and retained observation
Evidence location and next decision
```

| Candidate | Base                        | Inputs | Decision                                                                                                                                                |
| --------- | --------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fails     | Passes                      | Match  | The change owns it. Hand the worker the failing input, the expected and observed results, and a reproduction.                                           |
| Fails     | Fails at the same assertion | Match  | A baseline problem. Record it, and keep the release gate's real state visible.                                                                          |
| Either    | Either                      | Differ | Fix the comparison first. Nothing is decided.                                                                                                           |
| Passes    | Passes                      | Match  | Compare fixture identity, the selected case, and the environment with the first receipt. Keep the issue open while the original failure is unexplained. |

Inputs match when both replays use the same toolchain, fixture, and selection. Neither replay will be identical to the hosted runner, so the receipt says where each one differs from it.

The trap is two green replays of a check that went red in CI. When I ran this, the local fixture already contained "Organize a meetup", so the persistence case asserted something that was already true. Both runs were green and neither proved anything. Restore the empty starting state, confirm the title is absent before capturing, and rerun both.

Retries set a smaller trap. Playwright's starter configuration [retries a failed test twice in CI](https://playwright.dev/docs/test-configuration), and a retry gets a new browser, not a new database. In a dry run of this step, the test store lasted for the whole run. The first attempt failed at the assertion that was broken on purpose, and both retries failed earlier, at the check that the list starts empty. Read the first attempt.

If the failure looks like load rather than a regression, [Regression or load](pueue.md#regression-or-load) covers telling them apart, and [Verification and Evidence](verification-and-evidence.md) covers what each receipt can claim.

## Prove the revision you will merge

A passing branch can fail as soon as someone else's change lands. Before merging, update your branch against the target branch and rerun the required checks on that revision, and integrate ready pull requests one at a time. A run on an older revision cannot vouch for the new combination. On the default [pull request checkout](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), record the proposed merge commit you tested as well as the pull request head. If you deliberately check out the head instead, report that SHA as the tested commit. Once the validation workflow below has reported at least once, require its check and an up-to-date branch with [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches). Turn on **Do not allow bypassing the above settings** as well, because by default the rule doesn't apply to the repository's administrator, and that's you. With the rule on, GitHub refuses to merge a green pull request whose branch is behind, and `gh pr merge` says `the head branch is not up to date with the base branch`. `gh pr update-branch <number>` merges the base in, and the check runs again on the new revision.

> [!WARNING] A private repository needs a paid plan for these gates
> On GitHub Free, protected branches and [environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) work only in public repositories. A private repository gets both with GitHub Pro or Team, and [GitHub's plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) lists what each one includes. The simplest fix is `gh repo edit --visibility public --accept-visibility-change-consequences`, and then everything on this page works on a free account. It publishes the whole history, issues and pull requests included, so look through them first. If you'd rather stay private on a free account, rely on the merge guard below, which only reads check results. Don't store the Cloudflare token in GitHub at all, and keep releasing by hand.

Keep the required check present for every relevant event. [GitHub leaves a required check pending](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) when a path filter skips the workflow, so run the workflow and select work inside it. If a final required job reports several jobs' results, make it run even when an upstream job fails or skips, and have it tell a deliberate skip from a missing, cancelled, or failed job. Exercise a code change, a docs-only change, and an intentional failure before relying on the gate. Leave the failing pull request open, because the red-run comparison and the merge guard both practice on it.

Use [concurrency groups](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) to cancel superseded pull request runs. Scope the group so independent pull requests keep their own runs. Here's the top of a validation workflow, where each pull request gets its own group.

```yaml
name: Validation
on:
  pull_request:
permissions:
  contents: read
concurrency:
  group: validation-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
```

The rest of the file is the agent's to write. Hand it the requirements:

```text
Make the workflow that runs the selector the validation workflow. Put this at
the top of it: the name Validation, the pull_request trigger, read-only contents
permission, and one concurrency group per pull request that cancels a superseded
run. Keep one job that always runs and reports, so the required check is present
even when nothing is selected. Install a browser only when a browser spec is
selected. Record the pnpm and Node versions in the repository, and have the
workflow read them from there.
```

Expect a `packageManager` field in `package.json` and a `.node-version` file. [`pnpm/action-setup`](https://github.com/pnpm/action-setup) reads the first, and [`actions/setup-node`](https://github.com/actions/setup-node) reads the second through `node-version-file`. The job's name becomes the check's name, so that's the name branch protection requires. Open the pull request that adds the workflow and let it run once. That run is what gives branch protection a check to require.

Release from a separate protected workflow that serializes writes to the same production target, because a migration has a much longer memory than a cancelled test job. The first deployment went out by hand, from a reviewed commit, in [Cloudflare Wrangler](cloudflare-wrangler.md#match-the-deployed-revision). After this workflow's first release, every release comes from it, not from a laptop. Create a Cloudflare API token for it the way [Cloudflare's GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) describes, limited to the one account.

The token belongs on a GitHub [environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) named `production`. Create it yourself, under **Settings**, **Environments**, **New environment**, before any workflow names it. A job that names an environment that doesn't exist creates it, with no rules at all. Give it a gate before it holds anything. On a public repository, add yourself as a required reviewer, and the job waits for your approval before it can read the secrets. A private repository can't have required reviewers below GitHub Enterprise, so limit the environment to `main` instead, under **Deployment branches and tags**. A job on any other branch then fails before its first step, so the token is reachable only from `main`, and branch protection decides what lands there. No one approves the release run itself, so reading the pull request before you merge it is the approval. Then store the token and the account ID on the environment as the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Only a job that names the environment can read them.

Hand the agent the requirements, and read what it writes before you merge it:

```text
Write a release workflow for Narrowleaf, separate from the validation workflow.
It runs when a commit lands on main. One job builds once and uploads the build
output and the generated deployment configuration as an artifact, with a
checksum. A second job names the production environment, the only place
CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are stored. That job downloads
the artifact, verifies the checksum, applies any pending data migration with
the repository's own command, and then deploys those files with wrangler deploy
--message set to the commit SHA. It ends by printing wrangler deployments
status. Give the workflow its own concurrency group, and never cancel a run in
progress. Leave the passkey smoke check to a person. Show me the file before
you commit it.
```

Merging that file is itself a commit landing on `main`, so the workflow's first run starts with its own merge. With the secrets stored, that run is the first release from the workflow. Without them, the build job passes and the deploy job stops at its first Wrangler step, asking for `CLOUDFLARE_API_TOKEN`. If you aren't storing a token today, leave the workflow on its branch, or every merge to `main` ends in a red release run.

The migration step runs before the deploy, so for a moment the Worker that's already live reads the new schema. Write each migration so that Worker keeps working. If the deploy fails after the migration applied, re-run the failed job. It picks up the artifact the build job already uploaded, and the migration isn't applied twice, because D1 [records the migrations it has applied](https://developers.cloudflare.com/d1/reference/migrations/) and Wrangler applies only the rest.

Validation gets in front of a release through branch protection, not the trigger: nothing lands on `main` without the required check. The [live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check) stays a walk you do by hand, because it needs the passkey. The token template Cloudflare's guide uses lists no D1 permission, so a workflow that applies D1 migrations needs D1 edit access added to its token. Until this workflow has released once, ship the way the first release went out: by hand, from a clean checkout of the reviewed commit.

## Read merge policy from the base branch

There's a quieter way for a pull request to pass. If the list of required checks lives in a file in the repository and the guard reads it from the pull request's own tree, the pull request can delete a check and be judged by the shorter list. The change loosens its own gate.

Read the policy from the base instead. After fetching the base branch, print the file as it exists on the base commit, never from the working tree:

```sh
git fetch origin <base>
git show origin/<base>:<file>
```

Here `<base>` is the branch the pull request merges into, and `<file>` is the checked-in file that lists your required checks. `git show <revision>:<path>` prints that path as it exists at that revision, so the pull request's edits can't change what the guard reads.

Hand the agent the requirements:

```text
Write a merge guard for this repository. Keep the names of the required checks
in a file in the repository. Given a pull request number, the guard reads that
file from the pull request's base branch, never from the pull request's own
tree, and refuses unless every check named there has passed on the pull
request's current head commit. Have it print each required check and what it
found.
```

The guard can't judge the pull request that adds the list, because the base has no list yet. Merge that pull request on branch protection alone. Then check the guard against the practice pull request whose check fails on purpose. Run `gh pr update-branch <number>` so its branch has the list, delete the check's name from the list on that branch, and let the check finish on the new commit. A guard that reads the pull request's own tree finds nothing required and lets it through. Yours should print the check, say it failed, and refuse, because the base's list is the one in force. A change to the list needs its own review and takes effect only once it lands on the base.

Nothing runs the guard for you. Branch protection decides what GitHub's merge button allows, and the guard is for whoever merges from a terminal, and that's often an agent. It also has two limits. It reads results on the pull request's head commit, so it can't tell that the branch has fallen behind its base, and the up-to-date rule covers that. And reading the list from the base protects the list, not the check: a pull request run uses the workflow file, the selector, and the package scripts from the pull request itself, so a change to any of them can report a green check that ran nothing. When a diff touches those files, read it yourself before the green counts.

[Peanut Gallery](https://github.com/stevekinney/peanut-gallery)'s delivery skill has a merge guard built this way, worth reading once you've written your own.

## Cache computation

[GitHub's dependency cache](https://docs.github.com/en/actions/concepts/workflows-and-actions/dependency-caching) can save package downloads. A task cache saves the output of running a deterministic command. [Artifacts](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts) preserve results for people or another job to inspect. If the task output varies with the toolchain, platform, environment configuration, fixtures, or native dependencies, account for those inputs before you share cache results. Keep job IDs, credentials, and mutable test databases out of shared caches.

Use the pnpm version recorded in `package.json` and `pnpm install --frozen-lockfile` on the runner. [Setup Node's pnpm cache](https://github.com/actions/setup-node#caching-global-packages-data) can restore the package store, but the install still links the dependencies for that checkout. A task cache can skip execution entirely. To see the difference, run CI twice with the same inputs, then change an input to one task and check which work re-executes.

In the log, a cold run prints `pnpm cache is not found` and downloads every package. A restored one prints `Cache restored`, reuses every package, and still spends seconds linking them. A cache saved by a pull request's run [can be restored only by that pull request](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache), so a new pull request's first run is cold and its second restores. A pull request starts warm only once a workflow that runs on `main`, such as the release workflow, has saved a cache there.

Keep untrusted pull request jobs from writing a cache that a privileged job consumes. Record whether results were fresh or restored, and keep reports, screenshots, and builds tied to the checked revision.

## Keep evidence you can open later

Have browser tests retain a [trace on failure](https://playwright.dev/docs/trace-viewer) and upload it with the report and screenshots as [workflow artifacts](https://docs.github.com/en/actions/tutorials/store-and-share-data) using [`actions/upload-artifact`](https://github.com/actions/upload-artifact), whose `name` and `path` inputs you set. Run the upload step even when the test step fails, unless the run was cancelled: give it the condition `if: ${{ !cancelled() }}`. Give the artifact a name that distinguishes the run attempt and, if you shard, the shard. Use synthetic data so the report can be opened without leaking private captures or authentication state.

```sh
gh run view "$RUN_ID" --log-failed
gh run download "$RUN_ID" --dir ./ci-evidence
```

Check it by breaking a harmless test on a practice branch and handing a fresh reviewer only the run ID. It should find the failing assertion and open the trace without rerunning anything.

For each release from here on, preserve the build output and generated deployment configuration from the verified build, record the source SHA, and verify the artifact's checksum before deploying it from the privileged job. Smoke test the hosted app and record the deployed version next to the artifact identity. [Wrangler's deployment walkthrough](cloudflare-wrangler.md#deploy-and-check-the-result) covers the runtime checks.

> [!NOTE] Cloudflare-specific: what the release artifact contains
> On Workers the verified build produces a Worker bundle, static assets, and a generated deployment configuration, and the privileged job deploys exactly those files. The general idea is to deploy the artifact you tested rather than rebuilding it. On a hosted Node.js server the equivalent is a container image or build directory, identified by digest or checksum. Make the artifact on the runner, never from a laptop's `build/` folder, because a local build copies `.dev.vars` into `build/server/`. And deploy that archive, not a second build: in a dry run of this workflow, two builds of the same commit produced archives with different checksums, so a rebuild can't be checked against the first.

## When Turborepo earns its place

[Turborepo](https://turborepo.dev/) can skip a task when it has already seen the same inputs. One package is enough to use that cache. I'd start with plain `pnpm run` scripts and the selector you already have, then time the work you keep repeating in CI or in fresh worktrees.

Try it in a scratch directory with one `package.json`. These scripts make the cache easy to see. The build writes a file and the other two scripts print one line each.

```json
{
  "name": "turbo-single",
  "private": true,
  "packageManager": "pnpm@10.30.3",
  "scripts": {
    "build": "node -e \"require('node:fs').mkdirSync('build', { recursive: true }); require('node:fs').writeFileSync('build/out.txt', 'built')\"",
    "typecheck": "node -e \"console.log('types ok')\"",
    "test": "node -e \"console.log('tests ok')\""
  }
}
```

Put `node_modules/`, `.turbo/`, and `build/` on separate lines in `.gitignore`. Save this as `turbo.json`. The build's `outputs` entry tells Turborepo which files to restore from the cache.

```json
{
  "$schema": "https://turborepo.dev/schema.json",
  "tasks": {
    "build": { "outputs": ["build/**"] },
    "typecheck": {},
    "test": {}
  }
}
```

Run the same tasks twice with the same inputs. Delete the build output between runs so you can see it come back.

```sh
git init -q
pnpm add --save-dev --save-exact turbo@2.11.14
git add package.json pnpm-lock.yaml .gitignore turbo.json
git commit -qm 'Stage the single-package cache fixture'
pnpm exec turbo run build typecheck test
node -e "require('node:fs').unlinkSync('build/out.txt')"
pnpm exec turbo run build typecheck test
test "$(cat build/out.txt)" = built
```

The first run reports `0 cached, 3 total`. The second reports `3 cached, 3 total` and restores `build/out.txt`, so the final check passes.

If you later add workspace packages, [`--affected`](https://turborepo.dev/docs/reference/run#--affected) starts from the declared workspace graph, at package granularity: if any file in a package changed, all of that package's selected tasks run. Give the runner full history, because on a shallow checkout every package counts as changed. Set the base and head explicitly when the event's defaults differ from the comparison you need. Here's a workspace that already has `lint`, `check`, `test:unit`, and `build` tasks:

```sh
TURBO_SCM_BASE="$BASE_SHA" TURBO_SCM_HEAD="$VALIDATED_SHA" \
  pnpm exec turbo run lint check test:unit build --affected
```

To see the plan without running it, add `--dry=json` and read the task list. The root lockfile already counts. List other root-level files every task consumes, such as a shared `tsconfig.json`, under [`globalDependencies`](https://turborepo.dev/docs/reference/configuration#globaldependencies), then try the shared-configuration branch against the dry plan.

Turborepo's cache lives on the machine that ran the task. A [remote cache](https://turborepo.dev/docs/core-concepts/remote-caching) lets CI and every worktree restore each other's outputs. The rule from earlier still applies: don't let an untrusted pull request job write to a cache that a privileged job restores from.

> [!NOTE] Cloudflare-specific: a remote cache you host yourself
> [Turboflare](https://github.com/stevekinney/turboflare) is one Worker that serves Turborepo's cache API and keeps the artifacts in a private [R2](https://developers.cloudflare.com/r2/) bucket in your own account. The general idea is a shared store for task outputs, keyed by their inputs, that your runners and your laptop can both reach. Vercel's hosted remote cache does the same job.

Before you move on, close the practice pull requests and delete their branches: the three demo branches and the one that fails on purpose. If the release workflow is waiting for a token, leave its pull request open. Two shorter lessons are worth a stop first: [The Enforcement Ladder](the-enforcement-ladder.md) and [Linting for Agents](linting-for-agents.md). Then [The Delivery Loop](delivery-loop.md) queues the next slices. The first upgrade is the first change you'll push through this gate.
