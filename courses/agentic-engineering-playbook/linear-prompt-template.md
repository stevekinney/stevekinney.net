---
title: The Linear Prompt Template
description: 'Write the standing instructions Linear hands a coding agent with every issue, and keep the claim yours when you copy an issue as a prompt.'
---

A Ready issue says what to build. It doesn't say how to behave while building it. Every handoff needs the same few sentences around the ticket: the issue is the contract, check the anchor, say the job back before you edit, and leave the tracker alone. Type them by hand and one of them goes missing by the third handoff.

[Linear](https://linear.app/) has a place for those sentences. Its documentation describes a custom prompt: standing instructions for how an agent should approach any issue it's handed. I'll call what goes in it the **prompt template**. It isn't [the cold-start packet](handing-off-a-ready-issue.md#assemble-the-cold-start-packet), the brief you'll assemble for each handoff. It's the part of the packet that never changes from one issue to the next.

> [!NOTE] Taken from Linear's documentation
> The settings and shortcuts come from Linear's documentation on [code and reviews](https://linear.app/docs/code-and-reviews) and [assigning issues](https://linear.app/docs/assigning-issues). I tried the prompt with a practice ticket outside Linear. The settings and clipboard steps have yet to be tried in Linear.

## Where the template lives

Open Linear's Settings, then Account, then Code & reviews. That's where you turn on coding tools such as [Claude Code](https://code.claude.com/docs/en/overview) and [Codex](https://learn.chatgpt.com/docs/codex/cli), and where the custom prompt field is.

From an issue, the Work on issue menu opens with `W`, then `O`, and can open the issue in one of those tools. The terminal tools need Linear's desktop app.

## Write the template

Nothing in the template is new. The first line is the one you added to `CLAUDE.md` when you [set up the Linear project](planning-and-task-contracts.md#set-up-the-linear-project): the issue sets the scope, and nobody widens it. The anchor check comes from [recording the anchor commit](planning-and-task-contracts.md#record-the-anchor-commit). The rest is what [Handing a Ready Issue to a Fresh Session](handing-off-a-ready-issue.md) will ask of every worker: say the job back before editing, and hand back a diff with one evidence row per criterion.

Paste this into the custom prompt field and save it:

```text
The issue you were handed is the contract. Its expected observation, check,
and delivery boundary say what to build and where to stop. Do not widen it,
and do not change an acceptance criterion. If one looks wrong, say so and stop.

A cold-start packet or worker charter that comes with the issue narrows these
instructions. Where the two disagree, follow the narrower one.

First, check the anchor. Find the issue's Anchor line and the paths it cites,
then run:

  git merge-base --is-ancestor <anchor> HEAD
  git diff --stat <anchor>..HEAD -- <the cited paths>

Stop and report what you found if the issue has no Anchor line, if the first
command exits non-zero, or if the second prints anything.

Then, without editing anything, tell me the commit you start from, what you
will build, what you will not touch, and how you will prove each acceptance
criterion. List every open question whose answer would change what gets
built. Wait until I say go ahead.

After I say go ahead, create a branch named for the issue and commit your work
there. Hand back the branch, the commit, the diff, and one evidence row per
criterion: the criterion, the command or browser steps, the exit code or
manual result, what you observed, and the commit you observed it on. If you
could not observe a criterion, mark it unverified and say why.

Never push, merge, tag, or deploy. Never change the issue's status or write
to the tracker. Those moves belong to whoever handed you the issue.
```

A few of those lines are doing more than they look like.

- **The anchor check stops instead of sorting**: [`git merge-base --is-ancestor`](https://git-scm.com/docs/git-merge-base) exits non-zero when the anchor isn't in the checkout's history, so the worker can't quietly build on a different line of work. When a cited path has moved, the worker reports it and stops. Deciding whether the change is harmless is the [recheck at the claim](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim), and that's yours, because the answer can send the issue back to grooming.
- **It waits for go ahead**: That's the [echo test](handing-off-a-ready-issue.md#run-the-echo-test), built in. Even when an issue opens straight from Linear, the agent says the job back before it touches a file.
- **The narrower rule wins**: The template can't know which files one issue may touch. The [worker charter](handing-off-a-ready-issue.md#assemble-the-cold-start-packet) can, so the charter's "You may edit" line overrides "build what the issue says."
- **It names no harness**: There's no `CLAUDE.md`, tool name, or slash command in it, so the same text works when the issue goes to Codex.

## Keep the claim yours

Copying an issue as a prompt or opening it in a coding tool can move the issue to your team's first started status. The same setting covers both actions. In this course, the coordinator claims the issue before the worker starts.

The claim belongs to whoever coordinates the work. The grooming skill already leaves tracker updates with the coordinating session, and the worker charter forbids writing to the tracker. A claim made on purpose names the worker and the anchor commit in a comment, which [The Delivery Loop](delivery-loop.md#hand-it-to-a-fresh-worker) later turns into a skill. A status that moved because you copied some text names nobody. It also moves before the anchor check or the echo test has had a chance to send the issue back to grooming, so the board says the work started when it didn't.

Linear has a setting for this. Turn it off. If you leave it on, holding `Option` on macOS skips the change once. Either way, when you hand an issue off, make the claim yourself: assign the issue, move its status, and comment with the worker and the anchor commit.

## Copy one issue as a prompt

When you hand off the first Ready issue, "Open the local Inbox," try this once. Copy it as a prompt, paste it into a scratch file before you paste it anywhere else, and read what came along. Check two things: that your template is there, and that the Anchor line survived. If either is missing, you know what to add by hand.

Whatever Linear puts in, three parts of [the cold-start packet](handing-off-a-ready-issue.md#assemble-the-cold-start-packet) can't be on the issue, because you decide them when you hand the work off, not when you groom it:

- **Revision**: The full commit to start from, the branch, and the checkout path assigned to this worker.
- **First check**: The command that starts the app, the URL it prints, and the one thing to look at before editing anything.
- **Edit boundaries**: The charter's "You may edit" line, naming what this worker may change.

Add those below the copied text. The template's narrower-rule line makes them win.

Before anyone builds the first issue, [set up the review](independent-code-review.md) its candidate will face.
