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

| Change                                                                 | What it should select                                                                                          | Distrust the plan if                                                      |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A Markdown note                                                        | Formatting and link checks for that file, and a stated reason the app checks were left out                     | It runs the whole app suite, or omits the checks without saying why       |
| The save path or its fixture                                           | Types, lint, unit and integration tests including the [persistence check](persistence-check.md), and the build | The changed file is listed and the persistence check is absent            |
| `pnpm-lock.yaml`, `package.json`, `vite.config.ts` or `wrangler.jsonc` | Everything the app consumes: types, tests, and the build                                                       | It considers only package directory names, so a root file selects nothing |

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

Then compare the local plan with the hosted job's plan, writing down the base, tested revision, changed paths, and selected tasks on each side. A hosted pull request run may check out a merge commit rather than the branch head, so the tested revision is the likeliest difference. If the lists differ, inspect the base and the task's input list before you change either side. The fix is usually to make both read the same input. If a scheduled run finds a failure the selector missed, replay those revisions and fix the selector.

## Read a red run against its pinned base

A red run says nothing about your change until you know whether the base would have produced it too. Pressing rerun doesn't answer that. It adds load and, sooner or later, a green you can't explain.

So before anyone retries, run the same check on the candidate and on its exact base commit. Use the base SHA, not the branch name, because the branch may have moved or already contain a fix. Give both runs the same toolchain, fixture, and selection, and run them at the same time so they see the same load. In CI, a second job can check out the base with the [checkout action's `ref` input](https://github.com/actions/checkout). Locally, use a second worktree at that SHA.

![A flow from top to bottom. A red run, which you must not simply rerun, leads into a group holding two cards side by side: the candidate and the exact base commit by SHA. The group says both get the same toolchain, fixture and selection, at the same time. Both results go into a receipt. Four outcomes follow once the inputs are checked: inputs differ means nothing is decided, so fix the comparison; fails with base passing means the change owns it; same assertion fails means baseline; both pass means compare fixtures and keep the issue open.](assets/github-actions-for-agents-red-run-against-pinned-base.svg)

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

The trap is two green replays of a check that went red in CI. When I ran this, the local fixture already contained "Organize a meetup", so the persistence case asserted something that was already true. Both runs were green and neither proved anything. Restore the empty starting state, confirm the title is absent before capturing, and rerun both. If the failure looks like load rather than a regression, [Regression or load](pueue.md#regression-or-load) covers telling them apart, and [Verification and Evidence](verification-and-evidence.md) covers what each receipt can claim.

## Prove the revision you will merge

A passing branch can fail as soon as someone else's change lands. Before merging, update your branch against the target branch and rerun the required checks on that revision, and integrate ready pull requests one at a time. A run on an older revision cannot vouch for the new combination. On the default [pull request checkout](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), record the proposed merge commit you tested as well as the pull request head. If you deliberately check out the head instead, report that SHA as the tested commit. Require the validation check and an up-to-date branch with [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

Keep the required check present for every relevant event. [GitHub leaves a required check pending](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) when a path filter skips the workflow, so run the workflow and select work inside it. If a final required job reports several jobs' results, make it run even when an upstream job fails or skips, and have it tell a deliberate skip from a missing, cancelled, or failed job. Exercise a code change, a docs-only change, and an intentional failure before relying on the gate.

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

Release from a separate protected workflow that serializes writes to the same production target, because a migration has a much longer memory than a cancelled test job. The first deployment went out by hand, from a reviewed commit, in [Cloudflare Wrangler](cloudflare-wrangler.md#match-the-deployed-revision). After this workflow's first release, every release comes from it, not from a laptop. Create a Cloudflare API token for it the way [Cloudflare's GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) describes, limited to the one account. Store it and the account ID as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets on a GitHub [environment](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment) with required reviewers. Only a job that names that environment can read them, and only after a reviewer approves.

Hand the agent the requirements, and read what it writes before you merge it:

```text
Write a release workflow for Narrowleaf, separate from the validation workflow.
It runs when a commit lands on main. One job builds once and uploads the build
output and the generated deployment configuration as an artifact, with a
checksum. A second job names the production environment, so it waits for a
reviewer before it can read CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. That
job downloads the artifact, verifies the checksum, applies any pending data
migration with the repository's own command, and then deploys those files with
wrangler deploy --message set to the commit SHA. It ends by printing wrangler
deployments status. Give the workflow its own concurrency group, and never
cancel a run in progress. Leave the passkey smoke check to a person. Show me the
file before you commit it.
```

Validation gets in front of a release through branch protection, not the trigger: nothing lands on `main` without the required check. The [live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check) stays a walk you do by hand, because it needs the passkey. The token template Cloudflare's guide uses lists no D1 permission, so a workflow that applies D1 migrations needs D1 edit access added to its token. Until this workflow has released once, ship the way the first release went out: by hand, from a clean checkout of the reviewed commit.

## Read merge policy from the base branch

There's a quieter way for a pull request to pass. If the list of required checks lives in a file in the repository and the guard reads it from the pull request's own tree, the pull request can delete a check and be judged by the shorter list. The change loosens its own gate.

Read the policy from the base instead. After fetching the base branch, print the file as it exists on the base commit, never from the working tree:

```sh
git fetch origin <base>
git show origin/<base>:<file>
```

Here `<base>` is the branch the pull request merges into, and `<file>` is the checked-in file that lists your required checks. `git show <revision>:<path>` prints that path as it exists at that revision, so the pull request's edits can't change what the guard reads.

To check it, open a practice pull request that removes one required check from the list, with every other check passing. The guard should still demand the removed check, because the base's list is the one in force. A change to the list needs its own review and takes effect only once it lands on the base. [Peanut Gallery](https://github.com/stevekinney/peanut-gallery)'s delivery skill has a merge guard built this way, worth reading once you've written your own.

## Cache computation

[GitHub's dependency cache](https://docs.github.com/en/actions/concepts/workflows-and-actions/dependency-caching) can save package downloads. A task cache saves the output of running a deterministic command. [Artifacts](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts) preserve results for people or another job to inspect. If the task output varies with the toolchain, platform, environment configuration, fixtures, or native dependencies, account for those inputs before you share cache results. Keep job IDs, credentials, and mutable test databases out of shared caches.

Use the checked-in pnpm version and `pnpm install --frozen-lockfile` on the runner. [Setup Node's pnpm cache](https://github.com/actions/setup-node#caching-global-packages-data) can restore the package store, but the install still links the dependencies for that checkout. A task cache can skip execution entirely. To see the difference, run CI twice with the same inputs, then change an input to one task and check which work re-executes.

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
> On Workers the verified build produces a Worker bundle, static assets, and a generated deployment configuration, and the privileged job deploys exactly those files. The general idea is to deploy the artifact you tested rather than rebuilding it. On a hosted Node.js server the equivalent is a container image or build directory, identified by digest or checksum.

## When Turborepo earns its place

[Turborepo](https://turborepo.dev/) is a task runner that knows which packages changed and can skip work whose inputs haven't. Narrowleaf starts as one package with a handful of scripts. There, plain `pnpm run` scripts and your own selector are enough, and Turborepo would be machinery without a job.

Add it when you can name the repeated work it would remove: a second workspace package, or a task that runs again with unchanged inputs in CI, in each worktree, or both. Time the plain scripts first. If you notice the wait and the inputs really didn't change, it's earned. Otherwise, wait.

Once it's in, [`--affected`](https://turborepo.dev/docs/reference/run#--affected) starts from the declared workspace graph, at package granularity: if any file in a package changed, all of that package's selected tasks run. Give the runner full history, because on a shallow checkout every package counts as changed. Set the base and head explicitly when the event's defaults differ from the comparison you need. Here's a workspace that already has `lint`, `check`, `test:unit`, and `build` tasks:

```sh
TURBO_SCM_BASE="$BASE_SHA" TURBO_SCM_HEAD="$VALIDATED_SHA" \
  pnpm exec turbo run lint check test:unit build --affected
```

To see the plan without running it, add `--dry=json` and read the task list. Root files such as the lockfile still need to be declared as task inputs, or your shared-configuration branch will select nothing.

Next, [The Delivery Loop](delivery-loop.md) queues the next slices. The first upgrade is the first change you'll push through this gate.
