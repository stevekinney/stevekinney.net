---
title: The Delivery Loop
description: Queue the next Narrowleaf slices in Linear, turn picking, handing off and closing out an issue into a project skill, and ship the first upgrade with it.
---

Every step so far works when you drive it. Tell an agent "do the next ticket," and three things go wrong. It picks one that is still blocked. Two workers pick the same one. Or it closes the issue when the pull request merges, and nobody looks at the live site.

Each is a missing fact: which issues are free, who holds one, and when one is done, which is its [delivery boundary](planning-and-task-contracts.md#decide-when-an-issue-is-ready). So we write the loop down once, as a skill, and run the first upgrade through it.

Use the [Linear habits skill](planning-and-task-contracts.md#turn-the-linear-habits-into-a-skill) for the tracker writes the coordinator makes along the way.

## Queue the next slices

Start from the running app. The [product requirements](narrowleaf-product-requirements.md#what-ships-in-what-order) already give the order. Put it in Linear as native `blocked by` relations, so an agent reads it back instead of guessing.

| Order after the first release | Slice                                             | Waits for                                                                                   |
| ----------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1                             | First upgrade: storage for next actions           | The private list                                                                            |
| 2                             | Capture, Clarify, Focus as a real flow            | The first upgrade                                                                           |
| 3                             | Projects, People, Waiting For                     | Clarify and Focus                                                                           |
| 4                             | Search, weekly review, planning                   | Stable actions, projects and commitments                                                    |
| 5                             | Mobile capture, scheduling, optional integrations | The private list and reliable capture receipts (integrations also need a scoped connection) |

Give each issue a visible outcome and a check, like [the first ticket](planning-and-task-contracts.md#write-the-first-ticket). "Alex can turn a capture into a next action and find it in Focus" is an outcome; "Build Clarify" is a topic. The agent can't see this page, so the slices go in the prompt:

```text
Read the Narrowleaf project, then show me the proposed issues before you write
anything. Slice 1 already exists as "Prepare storage for next actions," so
reuse it. Draft one issue for each slice below, with a visible outcome, a check
and a delivery boundary.

2. Capture, Clarify, Focus as a real flow: turn a capture into a next action
   and do it from Focus.
3. Projects, People, Waiting For: track outcomes and promises.
4. Search, weekly review, planning: find anything, review weekly, break big
   actions into steps.
5. Mobile capture, scheduling, optional integrations: capture from a phone,
   schedule things, connect outside services.

Chain them with native blocked-by relations in that order, each blocked by the
one before it. After I approve the write, read everything back and name the
issues with no unresolved blocker.
```

You should see exactly one issue with no unresolved blocker: the first upgrade. If the read-back names two, a relation is missing. The table's last column says why each slice waits, and the chain is what the tracker enforces. The four new issues are drafts, and they stay drafts until each one's turn comes. Start by shipping the upgrade through the loop. Clarify is the next slice you take from the queue.

## Turn the loop into a skill

Build this skill in your workshop repository. A [project skill](skills.md) is the right home for a procedure every session follows the same way. Call it `delivery-loop`, in `.claude/skills/delivery-loop/SKILL.md` beside the grooming skill, and give it three modes:

- `plan`: report what could run, in waves, and change nothing.
- `next`: take one eligible issue through the whole loop.
- `run`: keep going until nothing is eligible or something fails.

Anything that pushes, merges, or changes a setting must not start on the agent's say-so, so mark the skill invoke-only with `disable-model-invocation: true` ([Configuring Skills](skill-configuration.md#configuring-invocation) explains it).

The next three sections are the skill's content, and [Write the skill](#write-the-skill) turns them into one prompt. `run` is a [Ralph loop](the-ralph-loop.md) with the tracker as its oracle, so write down what ends it first ([Goals and Loops](goals-and-loops.md)).

![A flow in two rows. The top row has four steps: an eligible issue, a claim that is read back, a recheck of the plan, and a fresh worker. A dashed arrow drops from the recheck to a card for going back to grooming. Below the fresh worker, the coordinator reruns every check. Then a frame holds four numbered gates in order: review, CI, deployment, and closeout. A worker's report is a claim, so the reruns come first, and the delivery boundary decides which gates apply.](assets/delivery-loop-one-pass.svg)

## Pick one unblocked Ready issue

An issue is **eligible** when it is Ready, every issue blocking it is done, and nobody holds a claim on it. Try it on paper, rewound to the day "Open the local Inbox" shipped, with the three issues that followed it. Two of them have shipped since, so this is practice, not the live queue. P is "A captured task survives reload," D is "Deploy a private task list," U is "Prepare storage for next actions," with D blocked by P and U blocked by D.

| Situation                                                        | Eligible | Why                             |
| ---------------------------------------------------------------- | -------- | ------------------------------- |
| P is Ready. D and U are groomed, each with an open blocker.      | P        | D waits on P, U on D            |
| P is done. D has no blocker left and passes its readiness check. | D        | U still waits on D              |
| P is done, but new evidence sends D back to draft.               | None     | U is blocked and D is not Ready |

None is a valid answer. A selector that offers U in the second row is broken, and a loop that invents work in the third is worse.

Never put two issues that touch the same files in the same wave. Two workers editing the Inbox row each pass their own checks and collide at merge, so serialize them with a `blocked by` relation.

## Hand it to a fresh worker

Claim first: assign the issue, move its status, comment with the worker and the anchor commit, and read it back. An invisible claim is not a claim. Then [recheck the plan against the anchor commit](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim). If any part needs revisiting, the issue goes back to grooming and the loop moves on.

The worker gets its own checkout, so its application, ports and task store are its own ([two worktrees](worktrees.md#walk-two-narrowleaf-worktrees)). Have the loop make it with `wt switch --create`, the way you do, so [the project's hooks](worktrunk.md#set-up-and-tear-down-with-hooks) run. In a dry run of this step the loop used `git worktree add`, and the new checkout had no settings file and no inspector port, so the development server refused to start. In a later dry run, on a machine where nobody had approved the hooks, the loop stopped here and gave three choices: approve the hooks, pass `--yes`, or release the claim. That's the right behavior, because approving hooks is your call and not the loop's.

The worker starts from [the cold-start packet](handing-off-a-ready-issue.md#assemble-the-cold-start-packet), passes the [echo test](handing-off-a-ready-issue.md#run-the-echo-test), and returns a diff with [one evidence row per criterion](handing-off-a-ready-issue.md#ask-for-the-diff-and-the-evidence). Ask for one more thing: a run of the checks [the selector](github-actions-for-agents.md#use-one-selector) picks for that diff. The issue's checks show the new behavior works, and the selector's show nothing else broke. Only the coordinator writes to the tracker.

## Close out with evidence

The coordinator reruns every acceptance check and the selector's checks, because a worker's report is a claim. Then four gates, in order.

- **Review**: [an independent reviewer](independent-code-review.md#ask-for-a-verdict-per-criterion) returns a verdict per criterion, and its findings are [verified before anyone acts](independent-code-review.md#verify-findings-before-you-act). Read the reviewer's rows, not the coordinator's sentence about them. In a dry run the coordinator reported every criterion met, and the reviewer's own list had one marked not met and one partly met.
- **CI**: the [checks](github-actions-for-agents.md#prove-the-revision-you-will-merge) pass on the exact commit you will merge, under a merge policy [read from the base branch](github-actions-for-agents.md#read-merge-policy-from-the-base-branch). A squash merge makes a new commit, so compare trees. If branch protection requires an up-to-date branch, `git rev-parse '<head>^{tree}' '<merged>^{tree}'` prints the same line twice.
- **Deployment**: the deployed revision is the one that passed, and [the live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check) passes.
- **Closeout**: the issue records the evidence and moves to Done.

> [!NOTE] Cloudflare-specific: matching the deployed revision
> The loop asks the host which revision is serving traffic and compares it with the commit that passed review. On Workers that is [the deployed version](cloudflare-wrangler.md#match-the-deployed-revision); on a hosted Node.js server it is the release or build identifier the platform reports.

The delivery boundary decides which gates apply. An issue bounded by "local behavior, independently reviewed" is done after review. One bounded by a live check stays open, pull request linked, until the smoke check passes on the live URL.

Watch how you link it. A pull request that says `Closes #4` closes a GitHub issue [the moment it merges](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue) into the default branch, and a Linear team's [pull request automation](https://linear.app/docs/github-integration) can move an issue to Done the same way. In a dry run the issue closed at the merge, before the live database had been migrated. Link without a closing word (`Part of`, not `Closes`), so the issue stays open until the coordinator closes it with the evidence. When the loop opens the pull request itself, it needs the same rule, so the prompt below carries it.

A live check can still fail after the merge. In a dry run the loop recorded the failure, kept the issue open, and left the rollback to the person running it. [Rolling back](cloudflare-wrangler.md#run-the-live-smoke-check) put the previous version back in front of traffic and changed nothing else: `main` still held the change that failed, and the next release would have shipped it again. After a rollback, revert the change on `main` or fix it before anything else merges.

## Write the skill

Those three sections fit in one prompt. It spells out the packet and the say-back, because the agent hasn't read [the hand-off lesson](handing-off-a-ready-issue.md#assemble-the-cold-start-packet).

```text
Write a project skill named delivery-loop, in
.claude/skills/delivery-loop/SKILL.md beside the grooming skill. Mark it
invoke-only. It takes one argument, the mode:

- plan: report what could run, in waves, and change nothing.
- next: take one eligible issue through the whole loop.
- run: keep going until nothing is eligible or something fails.

An issue is eligible when it is Ready, every issue blocking it is done, and
nobody holds a claim on it. None is a valid answer. Two issues that touch the
same files never share a wave.

For one issue, claim it first: assign it, move its status, comment with the
worker and the anchor commit, and read the claim back. Recheck the plan against
the anchor commit, limited to the paths the issue cites, and send the issue
back to grooming if any part needs revisiting. Give a fresh worker its own
worktree, made with wt switch --create so the project's hooks run, and a
packet: the issue, the design states, the revision and checkout path, the
anchor, the first check to run, and the finish condition. Before it edits
anything, have it say the job back. Ask for a diff, one evidence row per
criterion, and a run of the checks the repository's affected-check selector
picks for that diff. Only the coordinator writes to the tracker.

To close out, rerun every acceptance check and the selector's checks yourself.
Then apply the gates the issue's delivery boundary names, in order: an
independent review with a verdict per criterion, shown as the reviewer wrote
it; the required checks on the exact commit to merge; the deployed revision
matching that commit with a passing live smoke check; and a closeout comment
with the evidence before the issue moves to Done. Link the pull request to the
issue without a closing word, so a merge can't close the issue ahead of those
gates. Stop at the first gate that fails and report it.

Whoever starts a server stops it before reporting, by its process ID, never by
name.
```

Read what it wrote, commit it, and merge it like any other change. The mode is the skill's argument, so you type `/delivery-loop plan`. Try that first on your workshop queue while the upgrade is still a draft. It should report nothing eligible and leave the queue alone. A skill that offers the draft has dropped the Ready rule.

## Ship the first upgrade twice

Run the first storage upgrade through the loop. The Inbox already knows which tasks are open or done. The [next-action storage decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0033-link-next-actions-to-original-captures.md) adds an empty `next_actions` table in each person's SQLite Durable Object. Every future action links to its original capture. Alex sees the same Inbox and Done screens at this checkpoint.

Write the prompt and the checks below into the upgrade issue, then take it through [both readiness gates](planning-and-task-contracts.md#build-a-grooming-skill-and-a-reviewer). Once it's Ready in your workshop queue, `/delivery-loop plan` should show it as eligible and `/delivery-loop next` can take it.

Build a fixture using the old schema with fixed IDs and completion timestamps. Put "Organize a meetup" in the Inbox and two completed tasks in Done, including "Check the signup form." Keep the original snapshot and run both passes against the same populated copy.

```text
Append a transactional migration to the User Durable Object. Create an empty
next_actions table with a unique source_task_id referencing tasks(id). Keep
the existing tasks table, Inbox and Done statuses, and completion history.

Upgrade the populated fixture, then run the upgrade again on the same object.
Compare full task snapshots and owner data versions with the original. Check
that only the schema version advances on the first run and that a fresh
object gets the same schema. In an isolated fixture, prove a failed statement
rolls back its step, leaves the schema version unchanged, and emits
migration_failed with a request ID. Keep the failing fixture out of the deploy.
```

| Check               | Old fixture                                 | First run                                        | Second run               |
| ------------------- | ------------------------------------------- | ------------------------------------------------ | ------------------------ |
| Inbox task snapshot | One open row                                | Identical                                        | Identical                |
| Done task snapshot  | Two completed rows with recorded timestamps | Identical                                        | Identical                |
| `next_actions`      | Table absent                                | Empty table                                      | Same empty table         |
| Versions            | Recorded schema and owner data versions     | Schema advances, owner data version is unchanged | Both match the first run |

The second pass proves that the migration runner can reopen an already upgraded object safely. [Narrowleaf’s migration decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0017-additive-transactional-schema-migrations.md) explains where the schema version advances. A fresh object checks the other direction. It has to arrive at the same schema without any old tasks.

Rehearse rollback on a separate preview Worker with its own objects. Deploy the revision recorded on your first release card there, using the commit SHA or your `private-list` tag, and seed it through a synthetic account. Deploy the candidate, sign in as the same account, and read the original Inbox and Done rows. Roll preview back to its recorded Worker version and use the old code to capture and complete a task. Redeploy the candidate and confirm those writes survive. Record each revision and Worker version ID. An older version still has to work with the table the upgrade added.

Before production, set up the [Workers Logs alert](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#alert-on-application-events) for `migration_failed` on the production Worker. Use a disposable Worker to prove a synthetic failure reaches the chosen notification destination. After deployment, the first request to a person's object applies its pending SQLite migration. Use the [live revision check](cloudflare-wrangler.md#match-the-deployed-revision) and sign in with the existing synthetic account to confirm its known Inbox and Done rows. Keep the release open until the alert and the signed-in smoke check both have evidence.

When both runs match the table and the upgrade has cleared the loop's gates, tag the commit the live version names and push the tag.

```sh
git tag first-upgrade <commit>
git push origin first-upgrade
```

Save the fixture, the before and after rows, and the command you ran with the `first-upgrade` checkpoint ([the first upgrade](narrowleaf-steel-thread.md#the-first-upgrade), [rejoin](narrowleaf-steel-thread.md#rejoin-at-any-checkpoint)). If a check fails, leave the checkpoint untagged and record which data failed.

## Take on Clarify

The first upgrade makes Clarify possible. Start with the "Capture, Clarify, Focus as a real flow" draft. Use the [Clarify screen](narrowleaf-product-requirements.md#the-whole-product-at-a-glance) for the design rows and the [next-action storage decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0033-link-next-actions-to-original-captures.md) for what the issue must preserve. Then run the issue through the two [readiness gates](planning-and-task-contracts.md#decide-when-an-issue-is-ready).

Walk the deployed revision as Alex. Open Clarify on "Organize a meetup" and save "Email the venue about dates" as its next action. The original drops out of the Inbox. Open Focus beside Inbox in the signed-in navigation and find exactly one action, even if you submitted twice. The home URL still opens the Inbox. Complete it from Focus, then open `Original capture` on the Done row and check that it shows "Organize a meetup" after reload. An ordinary completed task keeps its existing Done row. Check that a temporary save failure keeps the draft available to retry.

The workshop proves Clarify live before the [MCP walkthrough](deploying-an-mcp-server-with-oauth.md). In the delivery queue, Clarify and MCP authorization can both start after the upgrade. The open Inbox walkthrough needs both slices deployed.

## Compare with Peanut Gallery

[Peanut Gallery](https://github.com/stevekinney/peanut-gallery) has the grown-up version in its `delivery` skill: invoke-only for the same reason ours is, with the same `plan`, `next` and `run` modes over "ready, blockers done, claim free." It adds what two days cannot afford to build:

- **Atomic claims**: a single write that a second worker cannot also win.
- **A guarded merge**: it merges only when the required checks passed on the exact commit, every review thread is resolved, and nothing moved since.

Its policy (base branch, merge method, required checks) lives in one optional file, and it is tracker-neutral, with Linear as one adapter. We leave out its `migrations` skill, which covers far more than the populated fixture in this exercise, along with the second-opinion skill and typed judgments.

We don't install it in this course. Read it after you have built your own, and you'll know what each part is doing for you.

Next, [Deploying an MCP Server with OAuth](deploying-an-mcp-server-with-oauth.md) gives an assistant its own door into Narrowleaf. [Handing the same issue across harnesses](claude-code-and-codex-together.md#hand-an-issue-across-harnesses) and [packaging the skill as a plugin](skills.md#from-a-project-skill-to-a-plugin) wait until after the retrospective.
