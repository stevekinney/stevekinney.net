---
title: Handing a Ready Issue to a Fresh Session
description: Give a new Claude Code or Codex session a cold-start packet, check it understood the job before it edits, and ask for a diff with evidence instead of a summary.
---

The session that groomed the ticket knows a hundred things the ticket does not say. Which save function is the real one. Why the Inbox has no sign-in screen yet. That the obvious fix was already tried and was wrong.

A fresh session knows only what you hand it. If the handoff works only because of what the first session remembers, it will fail the first time someone else picks up the work, or you open the same ticket in [Codex](https://learn.chatgpt.com/docs/codex/cli) instead of [Claude Code](https://code.claude.com/docs/en/overview).

So we hand one Ready issue to a fresh session on purpose, with a packet that carries everything. The issue is the first one from [the Linear project](planning-and-task-contracts.md#write-the-first-ticket): "A captured task survives reload."

## Assemble the cold-start packet

A **cold-start packet** is everything a worker needs to start, written so nobody has to ask a follow-up question. It has five parts: the ticket, the prototype, the relevant revision, the first check to run, and the finish condition. Put it in a file or the first message, never the groomer's head.

```text
Issue: A captured task survives reload (paste the full ticket text)
Prototype: the Inbox prototype link, and the states it settled (empty,
  populated, long title at phone width)
Revision: the full commit hash to start from, the branch, and the checkout path
  assigned to this worker
Anchor: the commit the ticket was groomed against, so the worker can see what
  changed since
First check: how to start the local app against an empty disposable task store,
  and the one thing to look at before editing anything
Finish condition: the acceptance criteria copied from the ticket, and the point
  where the worker stops
```

Then add the **worker charter**, one short block that says what the worker is for:

```text
You may edit: the files for the save path and its tests in this checkout.
You must not: write to the tracker, change an acceptance criterion, or widen the
  scope. If a criterion looks wrong, say so and stop.
You hand back: a diff, plus one evidence row per acceptance criterion.
```

The next two sections check that last line. For the fields a full brief carries, see [Delegating well](subagents.md#delegating-well). The same idea, aimed at your own next session, is [the session handoff skill](exemplar-skills.md#session-handoff).

## Run the echo test

Before any code, make the worker say the job back. You are comparing its understanding with the ticket while a wrong reading is still free to fix.

```text
Do not edit anything yet. Read the packet and tell me: what you will build, what
you will not touch, the revision you start from, the first check you will run
and what you expect to see, and the condition at which you will stop.
```

Compare the reply with the ticket line by line.

| Part                | A good echo                                                                  | A bad echo                                                      |
| ------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| What it builds      | One outcome in the ticket's words: the captured row survives a reload        | A paraphrase that has grown, such as "persistence and accounts" |
| What it won't touch | Names things the ticket excludes, such as hosted sign-in and deployment      | Says nothing, or "nothing else"                                 |
| First check         | The empty-store start, the capture, the reload, and a count of matching rows | "I'll run the tests"                                            |
| When it stops       | At the local boundary, with a diff and evidence                              | "When it works"                                                 |
| Revision            | The commit and path you gave it                                              | A different base, or a path that does not exist                 |

A bad echo is a gift. Fix the packet, not the worker.

## Ask for the diff and the evidence

A worker's summary is a claim. "Implemented persistence, all checks pass" tells you nothing you can check, because [a worker's report is a claim, not evidence](subagents.md#getting-reports-you-can-trust). Ask for a diff and one evidence row per acceptance criterion.

```text
Criterion: exactly one matching row remains after reload
Command: the exact command or browser steps, with the URL
Exit code: 0 (or the manual result, if no command applies)
Observation: 0 matching rows before capture, 1 after capture, 1 after reload
Commit: the revision the observation was made against
```

A row missing a field leaves its criterion unverified, whatever the summary says. A commit that is not the one in the diff means the evidence is about something else. [Match the evidence to the claim](verification-and-evidence.md#match-the-evidence-to-the-claim) covers what counts when the check is weaker than the criterion.

## Recheck the plan at the claim

Time passes between grooming and claiming, and other work lands. The ticket was true against one commit, and the base has moved.

The ticket carries its **anchor commit**, the revision its research was done against ([recorded when it was groomed](planning-and-task-contracts.md#record-the-anchor-commit)). At the moment of claiming, compare the anchor with the current base, limited to the paths the ticket cites.

```sh
git fetch origin
git diff --stat <anchor>..origin/main -- <path the ticket cites> <another path>
```

[`git diff`](https://git-scm.com/docs/git-diff) with `--stat` summarizes which files changed and by how much. The `--` ends the revisions and starts the paths, so only the files the ticket names are compared. Empty output means nothing the ticket relies on has moved. Replace `main` with your base branch if it has another name.

Sort each part of the plan into one of three piles.

- **Unaffected**: The change touched a cited file, but not anything the plan depends on, such as a comment.
- **Still true**: The code changed, and the premise still holds. Update the pointer and go on.
- **Needs revisiting**: The change undercuts the check. The save action now calls a different storage code path, but the test still mocks the old one. The user's expectation has not changed, but the way you verify it has, so the ticket goes back to grooming.

Do this before the worker starts, not after it builds on a stale premise.

## Use the first side quest

The worker will wander. It starts a second dev server on another port. It rewords an acceptance criterion so the check passes. It refactors a file nobody asked about, or adds a dependency the ticket never mentioned.

Do not just revert it. Stop at the first one and ask what would have prevented it:

- A clearer issue, because the ticket left the boundary unsaid.
- A permission boundary, because the worker could do something it should not.
- A hook, because the mistake is detectable at one moment in the session.
- An automated check, because it should fail for everyone, every time.

Add the cheapest one that would have held. [Pick a rung for the first side quest](the-enforcement-ladder.md#pick-a-rung-for-the-first-side-quest) walks one Narrowleaf example down the ladder.

Save the packet and the evidence rows with the issue, so a session in either harness can pick the work up. Then give the worker something real to run against: [open the app as Alex](seeded-development-user.md#open-the-app-as-alex) with a seeded local user.
