---
title: GitHub Actions for Agents
description: 'Run the same checks locally and in GitHub Actions, verify the actual merge candidate, and keep cached work distinct from delivery evidence.'
---

Three agents push three changes in ten minutes. Each branch passes locally, two touch the same package, and one changes how the tests are selected. Which revision are you about to merge, and what did anyone actually test?

I’d start with [GitHub Actions](https://docs.github.com/en/actions) when the repository lives on GitHub. It gives you events, runners, dependencies between jobs, and checks reported against commits. Keep the knowledge of how to build and test your application in the repository's normal commands. You want to be able to take a failing command out of a job log and run it in a [fresh worktree](worktrees.md).

```mermaid
flowchart TD
  accTitle: GitHub Actions validation and delivery
  accDescr: Worktrees and disposable runners invoke the same repository scripts. Pull requests and tested merge candidates receive revision-bound checks. Protected release jobs deploy and smoke-test the result.
  Local["Local worktree"] --> LocalResult["Focused feedback from repository commands"]
  LocalResult -. same commands .-> Commands["Repository lint, test, and build commands"]
  PR["Pull request update"] --> Runner["Disposable GitHub Actions runner"]
  Candidate["Locally tested merge candidate"] --> Runner
  Runner --> Commands
  Commands --> Evidence["Revision, check results, and artifacts"]
  Evidence --> Gate["Required merge checks"]
  Gate --> Release["Protected deployment after merge"]
  Release --> Smoke["Smoke test the deployed revision"]
```

## Choose what to run at each boundary

| Boundary     | Start here                                                                                       | Evidence to keep                                           |
| ------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Local edit   | Focused lint, types, and tests                                                                   | Command, result, and affected behavior                     |
| Pull request | Static checks, affected unit and integration tests, and build                                    | Selected and skipped work, checkout revision, and failures |
| Scheduled    | Broad browser coverage, flaky-test detection, and an uncached run when cache correctness matters | Failure details and any regression missed by selection     |
| Release      | Verified build, migration checks when applicable, and a deployed smoke test                      | Artifact or deployment identity and observed behavior      |

Start with the whole fast suite if it is cheap. On an early-stage project, run heavy browser, cross-browser, and load suites on a disposable runner on a schedule. When the change relies on browser behavior, run the focused spec while you work. Promote checks into the merge path when they protect a specific user-facing risk. Keep release evidence tied to the artifact you actually shipped.

[GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) give each job a fresh environment. Separate jobs can use the same port. Two services in one job still need separate addresses and state. Start with a standard runner. Consider a lightweight runner for a job that just computes the plan. A larger runner makes sense when you've measured memory or CPU pressure. Give untrusted changes disposable runners and read-only permissions, with deployment credentials reserved for protected jobs. GitHub's [secure use guide](https://docs.github.com/en/actions/reference/security/secure-use) covers pinning third-party actions to full commit SHAs and keeping untrusted pull request code out of privileged workflows.

## Use one selector

Write the test-selection logic once and use it locally and in pull request CI wherever those lanes select a subset. Lanes can choose different scopes under the same rules. An import graph alone misses files that tests open by path or discover via a glob. Shared configuration, lockfiles, fixtures, and generated inputs can also affect a task. If the comparison base or dependency graph is uncertain, run the broader check.

[Turborepo's `--affected` option](https://turborepo.dev/docs/reference/run#--affected) can start from the declared workspace graph. Give it sufficient Git history and explicit base and head revisions when the event's defaults differ from the comparison you need. Here's a repository that already has `lint`, `check`, `test:unit`, and `build` tasks:

```sh
TURBO_SCM_BASE="$BASE_SHA" TURBO_SCM_HEAD="$VALIDATED_SHA" \
  pnpm exec turbo run lint check test:unit build --affected
```

Print the base, checked revision, selected tasks, and the reason for each expensive lane. Save a small summary with the run. Try changing a shared fixture and check whether its consumers appear in the plan. If a scheduled run discovers a failure the selector missed, replay the same revisions and correct the selector.

## Prove the revision you will merge

A passing branch can fail as soon as someone else's change lands. Before merging, update your branch against the target branch and rerun the required checks on that revision. If several pull requests are ready, integrate them one at a time and rerun checks after each merge. A pull request run on an older revision cannot vouch for the new combination. On the default [pull request checkout](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), record the proposed merge commit you tested as well as the pull request head. If you deliberately check out the head instead, report that SHA as the tested commit. Where your repository plan supports [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), require the validation check and an up-to-date branch.

Keep the required check present for every relevant event. [GitHub leaves a required check pending](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) when a workflow is skipped by a path filter. Run the workflow and select work inside it. If you use a final required job that reports several jobs' results, make it run even if an upstream job fails or skips. It should distinguish a deliberate skip from a missing, cancelled, or failed required job. Exercise a code change, a docs-only change, and an intentional failure before relying on the gate.

Use [concurrency groups](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) to cancel superseded pull request runs. Scope the group so independent pull requests retain their own runs. Here's the top of a validation workflow: each pull request gets its own group.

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

Use a separate protected workflow for release. Serialize writes to the same production target and verify the candidate before deploying. A database migration has a much longer memory than a cancelled test job. Give previews their own credentials and mutable resources where practical, release them when the pull request closes, and set expiration on anything that can outlive a failed cleanup. See [Cloudflare Wrangler](cloudflare-wrangler.md#deploy-and-check-the-result) for the Worker example.

## Cache computation and keep evidence

```mermaid
flowchart LR
  accTitle: Cache reuse and validation evidence
  accDescr: Local and hosted runs can reuse deterministic outputs within their trust boundaries. The hosted check publishes the revision, task outcomes, and artifacts as evidence.
  Local["Local task"] <--> DevCache["Development task cache"]
  CI["Trusted CI task"] <--> CICache["Trusted CI task cache"]
  CI --> Evidence["Revision, result, and fresh or cached status"]
  Evidence --> Reports["Reports and release artifacts"]
```

[GitHub's dependency cache](https://docs.github.com/en/actions/concepts/workflows-and-actions/dependency-caching) can save package downloads. A task cache saves the output of running a deterministic command. [Artifacts](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts) preserve results for people or another job to inspect. If the task output varies with the toolchain, platform, environment configuration, fixtures, or native dependencies, account for those inputs before you share cache results. Keep job IDs, credentials, and mutable test databases out of shared caches.

Be picky about who can write a cache that a privileged job consumes. Keep development cache writes and untrusted pull request jobs outside that trust boundary. Record whether results were fresh or restored, and keep test reports, screenshots, and deployable builds associated with the checked revision. [Verification and Evidence](verification-and-evidence.md) covers which evidence is enough for each claim.

## Keep evidence you can open later

Use the checked-in pnpm version and `pnpm install --frozen-lockfile` on the runner. [Setup Node's pnpm cache](https://github.com/actions/setup-node#caching-global-packages-data) can restore the package store. The install still links the dependencies for that checkout. A task cache can skip execution entirely. To see the difference, run CI twice with the same inputs, then change an input to one task and check which work re-executes.

Have browser tests retain a [trace on failure](https://playwright.dev/docs/trace-viewer) and upload it with the report and screenshots as [workflow artifacts](https://docs.github.com/en/actions/tutorials/store-and-share-data). Run the upload step even when the test step fails, unless the run was cancelled. Give the artifact a name that distinguishes the run attempt and, if you shard, the shard. Use synthetic data so the report can be opened without leaking private captures or authentication state.

```sh
gh run view "$RUN_ID" --log-failed
gh run download "$RUN_ID" --dir ./ci-evidence
```

Break a harmless test on a practice branch. Give a fresh reviewer the run ID and ask it to locate the failing assertion and open the trace. It should be able to start diagnosing without rerunning the workflow.

For the release, preserve the Worker bundle, assets, and generated deployment configuration from the verified build. Record the source SHA and verify the artifact's checksum before deploying it from the privileged job. Keep the relative paths the generated configuration expects. Run a smoke test on the hosted app and record the deployed version next to the artifact identity. See [Wrangler's deployment walkthrough](cloudflare-wrangler.md#deploy-and-check-the-result) for the runtime checks.

## Price the feedback loop

Job sharding trades runner time for shorter waits. Suppose a test suite takes 24 minutes on one runner, setup takes 3 minutes per job, and shards split evenly.

| Shards | Elapsed minutes | Total runner minutes | Runner minutes at 200 runs |
| -----: | --------------: | -------------------: | -------------------------: |
|      1 |              27 |                   27 |                      5,400 |
|      2 |              15 |                   30 |                      6,000 |
|      4 |               9 |                   36 |                      7,200 |
|      8 |               6 |                   48 |                      9,600 |

For `n` equally fast and balanced shards, elapsed time is roughly `setup + tests / n`. Runner time is roughly `n × setup + tests`. Multiply by the number of runs and your [runner rate](https://docs.github.com/en/billing/reference/actions-runner-pricing). Measure queue time, the slowest shard, report aggregation, and retries before you decide whether to spend it. With [Playwright sharding](https://playwright.dev/docs/test-sharding), give each shard its own server, test data, and output. Upload blob reports and merge them after the runs finish. If an expected report is missing, fail aggregation.

The slowest shard sets the wall-clock time. Take six independent tests that run for 7, 5, 4, 3, 2, and 1 minutes. A static assignment that puts the 7- and 5-minute tests together takes 12 minutes. Put those two on their own runners, pair 4 with 3 and 2 with 1, and the same four runners finish in 7 minutes before setup. Historical timings can help with this once test durations are stable enough to predict.

A remote cache also has a limit. Two runs that miss on the same task at the same time can both do the work before either publishes a result. An execution coordinator could share an in-flight result keyed by the same inputs and trust boundary. Measure how much duplicate work you actually have before adding that coordination. Cut unnecessary work first. Pay for parallelism when it shortens the time to an accepted result.
