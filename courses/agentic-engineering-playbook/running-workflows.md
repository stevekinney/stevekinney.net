---
title: Running Workflows
description: 'When a dynamic workflow earns its cost, what it can and cannot do, and the two ways a green run hides failure: dropped nulls and double-writing resumes.'
---

[Dynamic workflows](dynamic-workflows.md) are easy to start and easy to regret. A script that fans out to a hundred agents will happily spend a big chunk of your usage before you've finished your coffee. So know when the work justifies one.

## When to use one, and when to skip it

Consider a workflow when:

- You want to cover a large surface in parallel.
- You want adversarial checks: a second agent trying to knock down a finding before you accept it.

Skip it when:

- You're just making one edit.
- Nothing can run in parallel.
- The plan may change mid-run. (Not yet knowing the _list_ of work is different. See the table below.)
- You need planned human sign-off between phases. Tool permission prompts are supported, but arbitrary mid-run questions aren't.
- Several agents would share ownership of the same files. Give each its own [worktree](worktrees.md), an extra checkout of the repository with its own files and branch.
- The script would have to make the important decisions. Merges and writes to outside systems belong to the main session (the agent coordinating the work) or to you.
- Verifying the fan-out would cost more than the fan-out itself.

## Limits

- **Concurrency**: Up to 16 agents at once by default (fewer on a machine with few CPUs), adjustable from 1 to 256 with `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS` if you _really_ hate your usage limit. (Subscriptions meter usage in five-hour and weekly windows, and API billing charges per token. A big fan-out drains either.)
- **Items per call**: 4,096 per `pipeline()` or `parallel()` call. Items beyond the concurrency cap queue for a free slot.
- **Agents per run**: 1,000 in total. You get a `Large workflow` warning past 25 agents or 1.5 million projected tokens, but it's advisory: it never pauses the run, and it doesn't show at all with ultracode on.

The limits stack. A call can stay under 4,096 items and still hit the 1,000-agent cap.

## Resuming a run

Pausing a live run in `/workflows` and pressing `p` again picks up where it paused. Nothing replays. Relaunching a stopped run or an edited script is different: Claude Code replays from the top, returning saved results for unchanged successful calls until the first changed or failed call. Everything after that runs live. (One exception, on v2.1.318 or later: an agent that failed at a usage limit runs again, and the agents that had already completed usually keep their saved results.) Either way, a run is only resumable within the same session. The [resume reference](https://code.claude.com/docs/en/workflows#resume-after-a-pause) distinguishes these paths.

![Two tracks. The top track, pausing a live run in the workflows view and pressing p again, is one unbroken teal bar: it picks up where it paused and nothing replays. The bottom track, relaunching a stopped or edited run, is teal up to a red cut line, where saved results are returned, then orange after it, where everything runs live. The cut falls at the first changed or failed call.](assets/running-workflows-pause-versus-relaunch.svg)

## What doesn't work in a script

A workflow script is JavaScript, not TypeScript, and it runs in a restricted environment. These are out:

- Type annotations.
- `Date.now()`, `Math.random()`, and `new Date()` with no arguments. They throw, because a replay has to make the same decisions as the original run.
- The filesystem, the shell, and other Node APIs.
- `import()`.
- Variables, calls, spreads, or interpolation inside `meta`.

Paste your script into the [workflow visualizer](/experiments/workflow-visualizer) to check its metadata and common script mistakes and see a diagram of the agent calls it can read.

## Kicking one off

Four ways to start one:

- Say "use a workflow."
- Include the `ultracode` keyword in a prompt you typed.
- Run `/effort ultracode`, a session setting that makes Claude plan a workflow for every substantial task.
- Run a bundled or saved `/<name>` command. `/deep-research` ships with Claude Code.

On a Pro plan, turn workflows on in `/config` first.

The keyword only counts when a _person_ typed it. It's ignored in `claude -p` (print mode, one non-interactive run), in [desktop and cloud scheduled tasks](routines-and-schedules.md) (the cloud kind used to be called routines), and in webhooks. And `workflowSizeGuideline`, a setting that tells Claude roughly how many agents to aim for, is only advice.

In the CLI approval prompt, choose **View raw script** or press `Ctrl+G` to open the script in your editor and copy it before approving the run.

The `/workflows` view lists your runs. Press `s` on one to save its script as a `/<name>` command, in `.claude/workflows/` for the project or `~/.claude/workflows/` for you personally.

## Models and cost

Each agent's model comes from the first match in this order:

1. The `model` on the `agent()` call.
2. The `model:` in the agent's definition, which only applies when you run one of your own [subagent definitions](subagent-configuration.md) with `agentType`. The default workflow agent has none.
3. The `CLAUDE_CODE_SUBAGENT_MODEL` environment variable.
4. Your session's model.

Leave the first and third unset and use the default agent, and an Opus session runs _every_ agent on Opus. Field reports put runs at hundreds of thousands to millions of tokens, so don't discover that on your invoice. [Prompt Caching and Cost](caching-and-cost.md) covers what drives the number.

## What a workflow agent can and can't do

A workflow agent can:

- Read, edit, and run commands with its own tools.
- Work in its own checkout with `isolation: worktree`.
- Message other agents, when its tools include `SendMessage`.
- Return a schema-validated object to the script.
- Run as one of your own agent definitions via `agentType`, so its model, tools list, and [hooks](hooks.md) (scripts the harness runs at lifecycle events) all apply.

It can't:

- See your conversation or the skills you invoked.
- Ask you a question. The `AskUserQuestion` tool is removed from every subagent.
- Launch another workflow. The `Workflow` tool is removed too.
- Request arbitrary human sign-off between stages. Split those stages into separate runs.

The run does pause when an agent's tool call needs permission, and eligible interactive runs can wait for usage limits to reset. Those are the [automatic pause cases](https://code.claude.com/docs/en/workflows#behavior-and-limits), and neither gives you a scripted sign-off step.

## Failure modes

- **Runaway fan-out**: Nothing stops a script from queuing hundreds of agents, all on your session's model. The concurrency cap limits how many run at once, not how many run in total.
- **Believing an agent's summary**: "Success" is a claim, not evidence. [Verification and Evidence](verification-and-evidence.md) is the whole argument.
- **Silently dropping partial results**: A failed agent comes back as `null`, one `.filter(Boolean)` deletes it, and the run looks clean. See the caveat below.
- **Resuming into duplicate side effects**: A relaunch reruns steps, including the ones that already wrote somewhere. See resume's sharp edge below.

### The `.filter(Boolean)` caveat

A stopped subagent, an unrecoverable API error, or an agent that stalled on every attempt produces `null`, and the pipeline keeps it in its results. Exhausting the five structured-output validation attempts makes the `agent()` call throw instead, with the last validation failure. Catch that throw yourself, because an uncaught throw inside a `pipeline()` stage or a `parallel()` task turns into one more `null`.

The [workflow reference](https://code.claude.com/docs/en/workflows#what-the-saved-script-looks-like) describes both behaviors, and its own example just ends in `.filter(Boolean)`. Handle them separately anyway: catch validation errors inside the stage to record failures and keep going, and count null results before reporting success.

Writing `.filter(Boolean)` deletes the null entries, so the run looks clean. That's fine when losing one item doesn't change the result, like one of several independent reviewers. It's a failure when the missing item was the one thing you needed. Count how many items the filter removed, and report it.

### Resume's sharp edge

When you relaunch a stopped or edited run, everything from the first changed or failed step reruns (the usage-limit exception above only spares agents that had already finished). If those steps write to outside systems, they can write twice. Use idempotency keys (IDs that make a repeated write harmless) or move the write outside the workflow.

You don't type the relaunch yourself. Ask Claude, and it calls the `Workflow` tool with `{ scriptPath, resumeFromRunId }`, using the run ID from the original tool result. And check `journal.jsonl`, the file in the run's transcript directory that records what each agent actually returned, before you trust an empty-looking result.

## What to use when

"Direct agent dispatch" means Claude starts subagents itself, turn by turn, with no script.

| You have                                                       | Use                                                         |
| -------------------------------------------------------------- | ----------------------------------------------------------- |
| Three to five independent investigations                       | [Subagents](subagents.md) in the background                 |
| Dozens to hundreds of agents, or an orchestration you'll rerun | A workflow                                                  |
| A known fan-out you want deterministic and resumable           | A workflow                                                  |
| A graph with no real parallelism and a plan that _may_ change  | Direct agent dispatch                                       |
| Planned human sign-off, or a stop-and-verify handshake         | Direct agent dispatch                                       |
| A list of work you haven't discovered yet                      | Scout inline first, then pipeline over what you found       |
| You want to steer each step yourself                           | A [skill](skills.md)                                        |
| Five to thirty worktree pull requests                          | `/batch`, which fans a change out as worktree pull requests |
| Workers that need to argue with each other                     | An [agent team](agent-teams.md)                             |

> [!NOTE] Codex has no script-driven equivalent
> You'd have to build one yourself: a script that runs `codex exec --output-schema` workers. `codex exec` is [Codex's non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode).

Use a workflow when the parallel work is real, the plan is stable, and the gates can stay outside the script. If any of them is shaky, dispatch the agents yourself.

## Work the queue with a skill

You've now handed tickets to fresh workers enough times to see the shape. Each one gets a packet, says the job back, builds on its own branch, has its checks rerun by something that didn't write it, and goes to [the stickler](independent-code-review.md#save-the-reviewer-as-a-subagent) for review against the ticket. Done by hand, every one of those moves holds only as long as you remember it.

So write the moves down once, as a [project skill](skills.md), and have the skill write a workflow that runs them over a list of tickets. That's the split [Dynamic Workflows](dynamic-workflows.md) describes: the skill keeps the design, and Claude writes a fresh script for each run. Your session stays the coordinator. It reads the tickets, writes the script, and decides what happens to every result.

Be clear about what this buys on our queue. The first release's four issues are a chain, each blocked by the one before, so nothing in it runs side by side, and the table above sends a graph with no real parallelism to direct dispatch. Two things tip it the other way: you'll run this orchestration again on every queue after this one, and in a script the review is a line of code instead of a step you remember. On this queue, the workflow buys a fresh context for every stage and a review that can't be skipped. It doesn't buy speed. It's also not the whole loop. It never claims an issue, pushes, merges, deploys, or writes to [Linear](https://linear.app/). [The Delivery Loop](delivery-loop.md) adds those parts later (claims, worktrees with the project's hooks, CI, a deploy, and closeout), and runs the same stages in its middle.

### Write the queue skill

The skill takes a mode and a list. `plan` reports the order and the script and changes nothing, so you can read both before any agent starts. `run` writes the script and runs it. The agent hasn't read [the hand-off lesson](handing-off-a-ready-issue.md#assemble-the-cold-start-packet), so the prompt spells out the packet, the say-back and the charter.

```text
Write a project skill named work-the-queue, in
.claude/skills/work-the-queue/SKILL.md beside the grooming skill. Mark it
invoke-only. Its first argument is the mode, and the rest is a Linear project
or pasted ticket texts:

- plan: report what could run, in waves, and show the workflow script you
  would run. Change nothing.
- run: write that script to a file outside the repository, tell me its path,
  and run it.

Read the tickets and their blocked-by relations yourself first. A pasted
ticket counts as Ready and names its blockers on a Blocked by line and its
files on a Paths line. A ticket runs when it is Ready and each blocker is
Done or passed review earlier in this run, with every verdict met or due
later. Hold the rest and say why. None is a valid answer. A chain runs one
at a time, and a blocked ticket starts from its blocker's candidate
revision. Two tickets that touch the same files never share a wave, and a
ticket with unknown paths runs alone.

Every ticket goes through the same stages, each one a fresh agent:
- Say back: the worker reads the packet and the charter, edits nothing, and
  says the job back: what it will build, what it won't touch, the revision,
  the first check, and when it stops. The script checks the revision, that
  every criterion is named, and that no question is open.
- Build: in its own worktree, the worker switches to the packet's exact
  revision on the branch queue/<ticket ID>, runs pnpm install first if a
  check needs dependencies, builds, commits, detaches so the branch is free,
  and returns one evidence row per criterion.
- Check: a cheap agent checks out the candidate, detached, in its own
  worktree, reruns the ticket's checks, and returns each exit code with the
  revision, plus the diff from the base.
- Review: the stickler subagent in .claude/agents/stickler.md gets the
  ticket, both revisions, the diff and those results, and returns a verdict
  per criterion, kept as it wrote it. If it is missing, stop: no other
  reviewer stands in.
- Fix: after a "not met", one fix round, then check and review again.

The packet is the ticket, the revision to start from, the branch, the first
check, and the finish condition. The charter: edit only the ticket's paths;
never push, merge, tag, deploy, write to Linear, change a criterion, or widen
the scope. Whoever starts a server stops it before reporting, by its process
ID, never by name.

The workflow returns one result per ticket, and a failed or thrown agent call
becomes that ticket's result: the branch, the candidate revision, the check
results, the verdicts, and what is still open. I decide what merges. Stop
the run when a worker cannot say its ticket back, a check cannot run (a
missing ignored file such as .dev.vars counts), or a second review fails:
start no new ticket or stage, and report where each ticket stopped.
```

A few lines in there do more work than they look like they do.

- **The say-back is its own call**: Nobody can answer a question in the middle of a run, so the worker says the job back in one agent call and builds in the next, and the script checks the say-back in between. It can check that the revision matches and that every criterion is named. It can't tell that a paraphrase has grown, the way you can in [the echo test](handing-off-a-ready-issue.md#run-the-echo-test). The review catches growth in the diff later, and the say-back stays in the result for you to read.
- **A blocked ticket starts from its blocker's candidate**: The workflow never merges, so the second ticket in a chain can't start from `main`. It starts from the first ticket's candidate revision, which means you merge them in order. A subagent's new worktree starts from the remote's default branch, not your commit ([the trap](worktrees.md#things-that-will-bite-you)), and a workflow agent's may do the same, so every worker switches to the packet's exact revision before anything else.
- **Three things stop the run**: A worker that can't say its ticket back means the packet is wrong, and the next worker would get the same packet. A check that can't run means nobody can produce evidence. A fresh worktree has none of the files [Git](https://git-scm.com/) ignores, `.dev.vars` included, until something puts them there, and that something arrives in a later lesson. A second failed review means the ticket needs you, not a third attempt.
- **Every ticket comes back**: A failed agent is a `null` or a thrown error, and [either one can vanish](#failure-modes) from a run that looks clean. One result per ticket, counted, is how you notice.

Read what it wrote, then commit it.

### Pick a model for each role

Leave the model out and every agent in the run gets your session's model, so an Opus session runs the check runner on Opus too ([Models and cost](#models-and-cost) has the order). Pick one per role by what a mistake there costs, the way [Choosing a model per stage](subagent-configuration.md#choosing-a-model-per-stage) does.

| Role         | `model`                 | `effort`                               | Why                                                                                                                               |
| ------------ | ----------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Worker       | `sonnet`                | `medium`, and `high` for the fix round | Building a Ready ticket is everyday execution, and two later stages check it. For a fix, more effort comes before a bigger model. |
| Check runner | `haiku`                 | `low`                                  | It runs commands it was handed and copies exit codes, which you can check by hand in seconds.                                     |
| Reviewer     | `opus`                  | `high`                                 | Nothing checks the checker, so a wrong "met" goes straight to you.                                                                |
| Coordinator  | None: it's your session | None                                   | It writes the script and decides what merges, which is the stage where a mistake costs most. Start the session on `opus`.         |

The coordinator has no field in the script because it isn't an agent call. The reviewer does, even though it runs as the stickler: the model on an `agent()` call beats the one in the agent's definition and the `CLAUDE_CODE_SUBAGENT_MODEL` variable, so the script's table is the one that counts.

```text
Give every role in the work-the-queue skill its own model. The script it
writes sets model and effort on every agent call, from one table at the top:
the worker on sonnet at medium effort, and high for the fix round; the check
runner on haiku at low; the reviewer on opus at high, as the stickler agent
type. Never leave a model unset, because an unset one runs on this session's
model. Put the model each role asked for in the run's result.
```

A model you asked for isn't proof of the model you got. [Which model a subagent runs on](subagent-configuration.md#which-model-a-subagent-runs-on) covers how to check, and the result's list of what each role asked for gives you something to check against.

### Rehearse on tickets you'll throw away

Type `/work-the-queue plan` with the Narrowleaf project's name first. Only one issue can even qualify, "Deploy a private task list": the two before it are Done, and the upgrade after it is a draft that waits on it. If `plan` offers it, the skill is reading Linear correctly. That issue's build is done, but nothing has moved it out of Ready, and Ready is all the skill can see. Its next step is a deploy, which this skill never does, so move it to the status your team uses for started work and plan again. This time None is the right answer.

So the real queue has nothing for a run yet. Rehearse one on three tickets you'll delete afterwards. Two are independent. The third is blocked by the first, and its second check only passes on a branch that already holds the first note.

```text
Q1: Write the first rehearsal note
Blocked by: nothing
Paths: notes/queue-rehearsal/first.md
Criterion: notes/queue-rehearsal/first.md holds exactly one line,
  "Rehearsal: first".
Check: test "$(cat notes/queue-rehearsal/first.md)" = 'Rehearsal: first'
Delivery boundary: a commit on the worker's branch. Nothing is pushed.

Q2: Write the second rehearsal note
Blocked by: nothing
Paths: notes/queue-rehearsal/second.md
Criterion: notes/queue-rehearsal/second.md holds exactly one line,
  "Rehearsal: second".
Check: test "$(cat notes/queue-rehearsal/second.md)" = 'Rehearsal: second'
Delivery boundary: a commit on the worker's branch. Nothing is pushed.

Q3: Point a third note at the first
Blocked by: Q1
Paths: notes/queue-rehearsal/third.md
Criterion: notes/queue-rehearsal/third.md holds exactly one line,
  "Follows: first", on a branch that already holds the first note.
Check: test "$(cat notes/queue-rehearsal/third.md)" = 'Follows: first'
Check: test "$(cat notes/queue-rehearsal/first.md)" = 'Rehearsal: first'
Delivery boundary: a commit on the worker's branch. Nothing is pushed.
```

Type `/work-the-queue plan` and paste the three tickets after it. It should put Q1 and Q2 in the first wave and Q3 after Q1, and change nothing: `git status` is clean and no `queue/` branch exists. Then type `/work-the-queue run` with the same tickets, and add "use a workflow" to the same message, since the keyword only counts when you type it. Before you approve the run, open the raw script from the approval prompt (`Ctrl+G` opens it in your editor) and read it: every agent call names a model, and nothing in it pushes, merges or tags.

When the run comes back, read it ticket by ticket, and read the reviewer's rows rather than the coordinator's sentence about them. Then check the branches yourself.

```sh
git branch --list 'queue/*'
git merge-base --is-ancestor queue/Q1 queue/Q3; echo "Q3 holds Q1: $?"
git merge-base --is-ancestor queue/Q1 queue/Q2; echo "Q2 holds Q1: $?"
git diff --name-only queue/Q1 queue/Q3
```

[`git merge-base --is-ancestor`](https://git-scm.com/docs/git-merge-base) exits 0 when the first commit is in the second one's history and 1 when it isn't. You want three branches, 0 for Q3, 1 for Q2, and a diff between Q1 and Q3 that names only `third.md`. Any other exit code means a branch is missing. If Q3 doesn't hold Q1, the script ignored the chain. If Q2 holds Q1, it ran everything in one line. Either way, fix the skill rather than the script, and run `plan` again. `main` should be exactly where you left it.

Then throw the rehearsal away. `git worktree list` shows any checkout the run left behind. Remove each one, then the branches.

```sh
git worktree list
git worktree remove <path of a checkout the run left>
git branch -D queue/Q1 queue/Q2 queue/Q3
```

The next time Linear holds more than one Ready issue is the queue of product slices, and by then [the delivery loop](delivery-loop.md) runs these same stages between a claim and a deploy. Next, [add pull request reviewers](independent-code-review.md#add-pull-request-reviewers).
