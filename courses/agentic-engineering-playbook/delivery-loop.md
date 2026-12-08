---
title: The Delivery Loop
description: Queue the next Narrowleaf slices in Linear, turn picking, handing off and closing out an issue into a project skill, and ship the first upgrade with it.
---

Every step so far works when you drive it. Tell an agent "do the next ticket," and three things go wrong. It picks one that is still blocked. Two workers pick the same one. Or it closes the issue when the pull request merges, and nobody looks at the live site.

Each is a missing fact: which issues are free, who holds one, and when one is done, which is its [delivery boundary](planning-and-task-contracts.md#decide-when-an-issue-is-ready). So we write the loop down once, as a skill, and run the first upgrade through it.

## Queue the next slices

Start from the running app. The [product requirements](narrowleaf-product-requirements.md#what-ships-in-what-order) already give the order. Put it in Linear as native `blocked by` relations, so an agent reads it back instead of guessing.

| Order | Slice                                             | Waits for                                                                                   |
| ----- | ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1     | First upgrade: an Inbox state on existing tasks   | The private list                                                                            |
| 2     | Capture, Clarify, Focus as a real flow            | The Inbox state                                                                             |
| 3     | Projects, People, Waiting For                     | Clarify and Focus                                                                           |
| 4     | Search, weekly review, planning                   | Stable actions, projects and commitments                                                    |
| 5     | Mobile capture, scheduling, optional integrations | The private list and reliable capture receipts (integrations also need a scoped connection) |

Give each issue a visible outcome and a check, like [the first ticket](planning-and-task-contracts.md#write-the-first-ticket). "Alex can turn a capture into a next action and find it in Focus" is an outcome; "Build Clarify" is a topic.

```text
Read the Narrowleaf project, then show me the proposed issues before you write
anything. Slice 1 already exists as "Add Inbox state to existing tasks," so
reuse it. Draft one issue for each of the other slices with a visible outcome, a
check and a delivery boundary. Chain them with native blocked-by relations in
the order shown, each blocked by the one before it. After I approve the write,
read everything back and name the issues with no unresolved blocker.
```

You should see exactly one issue with no unresolved blocker: the first upgrade. If the read-back names two, a relation is missing. The table's last column says why each slice waits, and the chain is what the tracker enforces. The workshop's main line ends with this queue and one shipped upgrade. What comes after extends the system.

## Turn the loop into a skill

A [project skill](skills.md) is the right home for a procedure every session follows the same way. Call it `delivery-loop`, in `.claude/skills/delivery-loop/SKILL.md` beside the grooming skill, and give it three modes:

- `plan`: report what could run, in waves, and change nothing.
- `next`: take one eligible issue through the whole loop.
- `run`: keep going until nothing is eligible or something fails.

Anything that pushes, merges, or changes a setting must not start on the agent's say-so, so mark the skill invoke-only with `disable-model-invocation: true` ([Configuring Skills](skill-configuration.md#configuring-invocation) explains it).

The next three sections are the skill's content. Read them, then have the agent write the skill from them. `run` is a [Ralph loop](the-ralph-loop.md) with the tracker as its oracle, so write down what ends it first ([Goals and Loops](goals-and-loops.md)). Try `plan` first: against the queue it reports one eligible issue and changes nothing.

![A flow in two rows. The top row has four steps: an eligible issue, a claim that is read back, a recheck of the plan, and a fresh worker. A dashed arrow drops from the recheck to a card for going back to grooming. Below the fresh worker, the coordinator reruns every acceptance check. Then a frame holds four numbered gates in order: review, CI, deployment, and closeout. A worker's report is a claim, so the reruns come first, and the delivery boundary decides which gates apply.](assets/delivery-loop-one-pass.svg)

## Pick one unblocked Ready issue

An issue is **eligible** when it is Ready, every issue blocking it is done, and nobody holds a claim on it. Try it on paper, rewound to the day "Open the local Inbox" shipped, with the three issues that followed it. Two of them have shipped since, so this is practice, not the live queue. P is "A captured task survives reload," D is "Deploy a private task list," U is "Add Inbox state to existing tasks," with D blocked by P and U blocked by D.

| Situation                                                        | Eligible | Why                             |
| ---------------------------------------------------------------- | -------- | ------------------------------- |
| P is Ready. D and U are groomed, each with an open blocker.      | P        | D waits on P, U on D            |
| P is done. D has no blocker left and passes its readiness check. | D        | U still waits on D              |
| P is done, but new evidence sends D back to draft.               | None     | U is blocked and D is not Ready |

None is a valid answer. A selector that offers U in the second row is broken, and a loop that invents work in the third is worse.

Never put two issues that touch the same files in the same wave. Two workers editing the Inbox row each pass their own checks and collide at merge, so serialize them with a `blocked by` relation.

## Hand it to a fresh worker

Claim first: assign the issue, move its status, comment with the worker and the anchor commit, and read it back. An invisible claim is not a claim. Then [recheck the plan against the anchor commit](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim). If any part needs revisiting, the issue goes back to grooming and the loop moves on.

The worker gets its own checkout, so its application, ports and task store are its own ([two worktrees](worktrees.md#walk-two-narrowleaf-worktrees)). It starts from [the cold-start packet](handing-off-a-ready-issue.md#assemble-the-cold-start-packet), passes the [echo test](handing-off-a-ready-issue.md#run-the-echo-test), and returns a diff with [one evidence row per criterion](handing-off-a-ready-issue.md#ask-for-the-diff-and-the-evidence). Only the coordinator writes to the tracker.

## Close out with evidence

The coordinator reruns every acceptance check, because a worker's report is a claim. Then four gates, in order.

- **Review**: [an independent reviewer](independent-code-review.md#ask-for-a-verdict-per-criterion) returns a verdict per criterion, and its findings are [verified before anyone acts](independent-code-review.md#verify-findings-before-you-act).
- **CI**: the [checks](github-actions-for-agents.md#prove-the-revision-you-will-merge) pass on the exact commit you will merge, under a merge policy [read from the base branch](github-actions-for-agents.md#read-merge-policy-from-the-base-branch).
- **Deployment**: the deployed revision is the one that passed, and [the live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check) passes.
- **Closeout**: the issue records the evidence and moves to Done.

> [!NOTE] Cloudflare-specific: matching the deployed revision
> The loop asks the host which revision is serving traffic and compares it with the commit that passed review. On Workers that is [the deployed version](cloudflare-wrangler.md#match-the-deployed-revision); on a hosted Node.js server it is the release or build identifier the platform reports.

The delivery boundary decides which gates apply. An issue bounded by "local behavior, independently reviewed" is done after review. One bounded by a live check stays open, pull request linked, until the smoke check passes on the live URL.

## Ship the first upgrade twice

Run the first Inbox upgrade through the loop. It changes rows that already exist, so judge it by what happens to them, not by the new screen. Build the fixture first: two tasks written by the old version. "Organize a meetup" is open, with no Inbox state yet. "Check the signup form" is completed. Keep the original untouched and work on copies. The prompt below is the check on the issue "Add Inbox state to existing tasks."

```text
Inspect how tasks are stored and read in this repository. Add the smallest
additive change that lets a task show an Inbox state, and preserve existing
tasks, their IDs and their completion. Apply the repository's own upgrade
procedure to a disposable copy of the two-task fixture, then apply it again.
After each run, report every task's ID, title and state and the total row count.
Tell me what the previous version of the code would read on the upgraded data.
```

| Check                                | Old fixture  | First run          | Second run         |
| ------------------------------------ | ------------ | ------------------ | ------------------ |
| "Organize a meetup" ID and title     | Known values | Same               | Same               |
| "Organize a meetup" state            | Open         | Open, in the Inbox | Open, in the Inbox |
| "Check the signup form" ID and title | Known values | Same               | Same               |
| "Check the signup form" state        | Completed    | Completed          | Completed          |
| Total rows                           | 2            | 2                  | 2                  |

The trap is an upgrade that looks right on screen. One that writes a new row per old task shows the same Inbox, and the row count of 4 and the changed IDs give it away. One that puts "Check the signup form" in the Inbox makes finished work reappear as unfinished. The second run catches an upgrade that duplicates on every pass. Green runs only prove the way forward, so watch the previous version read the upgraded data before you call a rollback safe.

When both runs match the table and the upgrade has cleared the loop's gates, tag the commit the live version names and push the tag:

```sh
git tag first-upgrade <commit>
git push origin first-upgrade
```

Save the fixture, the before and after rows, and the command you ran with the `first-upgrade` checkpoint ([the first upgrade](narrowleaf-steel-thread.md#the-first-upgrade), [rejoin](narrowleaf-steel-thread.md#rejoin-at-any-checkpoint)). If a check fails, leave the checkpoint untagged and record which data failed.

Then the continuation. The next eligible issue in the queue is "Capture, Clarify, Focus as a real flow," where Alex turns the "Organize a meetup" capture into a next action and completes it from Focus. It was blocked until the Inbox state shipped.

## Compare with Peanut Gallery

[Peanut Gallery](https://github.com/stevekinney/peanut-gallery) has the grown-up version in its `delivery` skill: invoke-only for the same reason ours is, with the same `plan`, `next` and `run` modes over "ready, blockers done, claim free." It adds what two days cannot afford to build:

- **Atomic claims**: a single write that a second worker cannot also win.
- **A guarded merge**: it merges only when the required checks passed on the exact commit, every review thread is resolved, and nothing moved since.

Its policy (base branch, merge method, required checks) lives in one optional file, and it is tracker-neutral, with Linear as one adapter. We leave out its `migrations` skill, which covers far more than a two-row fixture, along with the second-opinion skill and typed judgments.

Install it after you have built your own. It needs version 0.14.0 or later; `claude plugin list` shows the installed version.

```sh
claude plugin marketplace add 'stevekinney/agent-plugins#main'
claude plugin install peanut-gallery@stevekinney --scope project
```

Next, [hand the same issue across harnesses](claude-code-and-codex-together.md#hand-an-issue-across-harnesses). Once the skill is worth sharing, [package it as a plugin](skills.md#from-a-project-skill-to-a-plugin).
