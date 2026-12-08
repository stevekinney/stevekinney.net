---
title: Goals and Loops
description: '/loop repeats work on a schedule while /goal keeps going until a model says the condition is met. Learn which jobs each one covers and which are still yours.'
---

Sooner or later you want the agent to keep going without you. Claude Code ships two commands for that, and people mix them up.

- `/loop` repeats a prompt on a schedule that lives inside your open [session](why-systems.md) (one conversation with the agent, from launch until you exit).
- `/goal` keeps the agent working until an evaluator decides a condition you wrote has been met.

The short version: `/loop` is for waiting; `/goal` is for working. Use `/loop` to _notice_ a change, like a deploy finishing. Use `/goal` to move work toward something you can check.

## Four jobs every automated loop needs

A **turn** is one round where the agent responds to a message, running as many commands as it needs before it waits. Some settings count **agentic turns** instead: one model request plus its tool calls, so one turn can contain dozens. Any loop that runs without you has four jobs:

- **Trigger**: What starts the next turn.
- **Target**: What should become true.
- **Oracle**: What decides whether it's true. A good oracle is one the agent being judged can't edit or argue with.
- **Governor**: What forces a stop: caps on time, agentic turns, tokens, spend, or attempts, plus stall detection and a kill switch.

`/loop` only handles the trigger. `/goal` handles the target and uses a separate evaluator model as the oracle. That's a weaker oracle than a test suite's exit code: it judges only the evidence that gets surfaced, so a persuasive transcript can sway it, and it can't verify files it never read. The governor is on you.

![A grid with four jobs as rows and two commands as columns. Trigger is covered by /loop. Target is covered by /goal. Oracle is covered weakly by a separate evaluator model under /goal, weaker than a test suite's exit code. The Governor row is empty for both commands and highlighted in red: caps, stall detection, and a kill switch are on you, since neither command supplies caps. A footnote notes that per-run caps exist only in print mode.](assets/goals-and-loops-four-jobs.svg)

> [!NOTE] Codex's `/goal` is a different pattern
> [Codex](https://learn.chatgpt.com/docs/codex/cli) ships a command with the same name, but the model doing the work audits itself, and its budget only asks it to wrap up. [More on Codex's `/goal`](goals-and-loops-in-practice.md#more-on-codexs-goal) has the details.

## What a good goal includes

Put five things in the goal text:

- **Outcome**: The state you want when it's finished. This is the target.
- **Evidence**: What the agent should show to prove it got there. This is what the oracle looks at.
- **Constraints**: What it must not touch along the way. None of the four jobs covers this one, so it's easy to forget.
- **Budget**: How much time, how many agentic turns, or how much money it may spend.
- **Blocker**: What counts as stuck, and what to do about it.

Budget and blocker are governor inputs, but the goal text only enforces them softly. Add a clause like `or stop after 20 turns` and Claude reports progress against it each turn while the evaluator judges it from the conversation. That's a model reading a transcript, not a hard cap.

You want three ways for a goal to end: success, blocked, and budget exhausted. The evaluator's verdicts can produce only two of them. "Met" is success, and "impossible" (it judged the condition can never be satisfied) is close to blocked. Budget exhausted isn't a verdict. That stop clause is the closest you get, and it's still the evaluator's call.

Three distinctions help. A checklist is _not_ a goal: it lists steps, while a goal states the end condition. A schedule is _not_ a budget: a `/loop` interval says when to run, not when to stop. And a test is a _proxy_ for an objective, not the objective itself.

## Make the target falsifiable

- **Bad**: "Make this polished."
- **Better**: "The following tests must pass, and the API examples must match the documentation."

The first can never be wrong, so it can never be finished. The second can fail loudly, which is what you want.

## Limits are on you

Set a limit on time, agentic turns, tokens, or spend. Also write a no-progress limit into the condition: "stop after three attempts that don't change the result." That's different from `/goal`'s built-in stall guard, covered below, which only trips when the agent stops using tools for several turns in a row.

`--max-budget-usd` and `--max-turns` (which counts agentic turns) only work in print mode: `claude -p`, one non-interactive run. Even there, the dollar cap is checked against a client-side cost estimate and spend can pass it, so leave headroom. Interactive sessions, `/loop`, and cloud scheduled tasks (formerly routines) have no per-run dollar cap, so you build your own governor. [The Ralph Loop](the-ralph-loop.md) is how you build one.

## How `/goal` works

`/goal` is a `Stop` hook in disguise. A [hook](hooks.md) usually runs a script automatically at a lifecycle event, and `Stop` fires when the agent finishes a turn. `/goal` installs a session-scoped, prompt-based `Stop` hook that asks a model to judge instead of running a script. After every turn, a small, fast model (Haiku, by default) reads your condition and the conversation so far and returns one of three verdicts:

- **Not yet met**: Claude keeps going, using the evaluator's reason as guidance.
- **Met**: The goal clears and is recorded as achieved.
- **Impossible**: The evaluator judged the condition can never be satisfied. The goal clears and is recorded as failed.

The rest of the behavior:

- **Commands**: `/goal <condition>` sets a goal and starts working. A bare `/goal` shows status and token spend, and `/goal clear` removes it. Resuming a session restores an active goal.
- **Stall guard**: If Claude stops using tools for several turns in a row, Claude Code hands control back to you. The goal stays set, and evaluation resumes after your next message.
- **Permissions don't change**: A goal doesn't change your [permission mode](https://code.claude.com/docs/en/permissions), meaning how much the agent may do without asking. To walk away, use `auto`, where a classifier approves the actions it judges safe. Otherwise the next permission prompt just waits for you.
- **Errors**: Authentication failures, an exhausted credit balance, an unfixable context overflow, and an unavailable model clear the goal. Fix the cause and set it again. Other errors leave it set: Claude Code retries ones that tend to clear on their own (an overloaded server) and pauses after three tries, or pauses at once when a retry would only repeat the failure, like a rate limit.
- **Background work**: Evaluation waits while subagents or background shell commands are still running. If they _keep_ running, Claude Code does a check-in at 30 minutes (then an hour, then every two hours). It lists the running tasks, and Claude reads their output, keeps waiting on ones that are progressing, and fixes or stops any that are stuck.

The [`/goal` documentation](https://code.claude.com/docs/en/goal) has the rest.

## How `/loop` works

What you type decides which kind of loop you get.

- **`/loop 5m …`**: A fixed, recurring cron job (a task that fires on a clock) with an ID. Claude schedules it with the `CronCreate` tool.
- **`/loop …` with no interval**: Self-paced. Claude picks a delay of 1 to 60 minutes after each run.
- **A bare `/loop`**: Runs the built-in maintenance prompt (continue unfinished work, tend the current branch's pull request, run cleanup passes when nothing else is pending), or your `loop.md` if you have one. [Goals and Loops in Practice](goals-and-loops-in-practice.md) covers `loop.md`.

Every run is an ordinary turn in the _current_ conversation, so context accumulates. Each run costs a little more than the last until compaction (replacing the conversation so far with a summary) kicks in, and there are no interactive caps on turns, dollars, or iterations.

Some sharp edges:

- **Self-paced loops can die quietly**: If a run finishes without scheduling the next one, the loop just ends. Set `CLAUDE_CODE_LOOP_KEEPALIVE=1` and Claude Code runs one extra iteration about 20 minutes later instead. If _that_ run forgets too, the loop still ends.
- **Stopping is asymmetric**: A self-paced loop ends when you press `Esc` on an empty prompt while it's waiting, or ask Claude to stop. A fixed-interval loop ignores `Esc` and keeps firing until you ask Claude to cancel it (it deletes the task by ID) or it hits the 30-day expiry. `/tasks` lists both kinds, and `x` there stops one after asking.
- **A `/loop` task belongs to its session**: `/clear` removes session tasks. Closing the session stops tasks firing. `--resume` or `--continue` restores unexpired fixed-interval `CronCreate` tasks, and recurring tasks expire after 30 days (seven if you created them before v2.1.330). Self-paced loops, expired recurring tasks, and elapsed one-shot tasks don't come back. The [scheduled-task limitations](https://code.claude.com/docs/en/scheduled-tasks#limitations) spell out these exceptions.

A desktop or cloud scheduled task outlives any session. [Routines and Schedules](routines-and-schedules.md) covers them, and the [scheduled tasks documentation](https://code.claude.com/docs/en/scheduled-tasks) covers the scheduler.

A goal you can't fail is just a wish with a token meter running.
