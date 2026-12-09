---
title: Retrospectives
description: Turn one real failure into a check, a better ticket, or a decision record. Replay the fix against the failure, then schedule a review of whether it helped.
---

A team that fixes each failure and moves on meets the same failure again in a month, phrased differently. The fix lived in someone's head, or in a pull request nobody will open again. The next agent starts cold and walks into the same hole.

The usual cure is a retrospective, and the usual retrospective produces a paragraph of good intentions: "be more careful with fixtures." No agent will ever read that paragraph, and no check will ever enforce it. So we do a smaller, stricter version. One failure, one change, one proof it works, one date to find out whether it helped.

![Six numbered cards in a snake. The top row runs left to right: pick one real failure, find the earliest check, route the lesson. The bottom row runs right to left: replay the prevention, highlighted in red because an untested prevention is a guess, then have a fresh session recover it, then schedule the review with a date, a baseline, and what would count.](assets/retrospectives-one-failure-one-change.svg)

## Pick one real failure

Pick one actual failure from the build, not a theme. "Our tests are flaky" is a theme. Here is a failure:

```text
Original hosted run   Candidate C   persistence case, fresh empty store   fails on reload
Local replay          Candidate C   same case name, demo seed loaded     green
Local replay          Base B        same fixture                         green
```

C is the candidate and B is its pinned base. Both pass locally, and the hosted run fails. Those three rows are the observations, and you write them down before anyone explains them. Only then look for the cause. Here it is the fixture: the demo seed already contains "Organize a meetup", so the local case asserts a row that was there before the write it was meant to test.

Your own list will differ. A duplicate insert, a stale review, and an inspector collision all qualify. Take whichever one cost you the most time. If the failure was a session going in circles rather than a defect, start with [Recovering a Failing Session](recovering-a-failing-session.md) first.

## Find the earliest check that could have caught it

Walk the flow from the left: the ticket, the handoff, a lint rule, a test, review, CI, the live check. Name the earliest step that could have caught the failure. It is usually the cheapest, because nothing has been built on top of it yet.

| Failure             | Earliest step that could have caught it                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Misleading fixture  | The test itself, by counting zero matching rows before capture ([Start from zero](persistence-check.md#start-from-zero))     |
| Duplicate insert    | A test that counts rows after reload ([A Persistence Check That Can Fail](persistence-check.md#count-the-rows))              |
| Stale review        | The claim, by [rechecking the plan](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim)                              |
| Inspector collision | A hook that refuses a second server ([the first side quest](the-enforcement-ladder.md#pick-a-rung-for-the-first-side-quest)) |

For the fixture, the ticket already said the task store contains no task named "Organize a meetup." The words were right, but a ticket cannot fail. Nothing carried them into the test, so the test was the earliest step that could.

## Route the lesson

Put the fix where it will be read at the moment it matters. Prose in a retrospective document is read by no one at that moment.

| If the failure was                                       | The fix goes in                                                                                                                        | Because                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| A stable rule a script can check                         | A test, a lint rule, or a required check ([The Enforcement Ladder](the-enforcement-ladder.md))                                         | It refuses, whatever anyone remembers                  |
| A requirement the worker could have seen before starting | The issue template or the grooming skill ([Planning and Task Contracts](planning-and-task-contracts.md#decide-when-an-issue-is-ready)) | The next worker reads it first                         |
| A convention a script cannot check                       | One line in the instruction file ([User and Project Instructions](user-and-project-instructions.md))                                   | It is a request, so keep it short                      |
| A judgment call, with evidence that could go stale       | A [decision record](where-state-lives.md#write-a-decision-record)                                                                      | It carries a date, a commit, and a reopening condition |

The fixture failure is a stable rule: the starting state must be checked, not assumed. It becomes a check, plus a decision record that says why the check exists and when to reopen it.

## Replay the prevention

An untested prevention is a guess. Run the new check against two cases.

- **The real failure**: the legacy case with the seeded demo store. The check should now fail, and say the starting state was not empty.
- **One case that was fine**: a case that starts from an empty store. The check should leave it green.

If it catches the first and flags the second, it is too broad. If it misses the first, you have written a check for a failure you did not have. Keep both outputs. They are the evidence in the record.

## Have a fresh session recover it

Write the retrospective record in `Retrospectives/` in [the vault](where-state-lives.md#start-a-fresh-vault). Include the failure, earliest check, prevention, both replay results, baseline, and review date. If you made an architectural decision, keep its record in `Decisions/` and link it from the retrospective. Open a fresh session in the repository so it finds the vault from `CLAUDE.md`, then paste this:

```text
We are about to change how persistence cases set up their starting state. What
did we decide about seeded fixtures? Find the current decision and the evidence
it cites. Tell me which commit it was true at, which check enforces it, and what
should reopen it. If the notes don't establish one of those things, say what you
couldn't find. Do not edit anything.
```

You are looking for specifics: the decision, the replay output, the commit, the reopening condition. "Fixtures should be careful" means the record is too vague. If the answer comes from memory, or cites a measurement that is in no note, fix the record and try again in another fresh session. [Let a fresh session recover a decision](where-state-lives.md#let-a-fresh-session-recover-a-decision) covers what a good answer looks like.

## Schedule the review

Put a date on checking whether the change helped, and say what would count. "The duplicate-insert failure has not recurred in three weeks" is a result. "It feels better" is the mistake [Measuring whether it works](why-systems.md#measuring-whether-it-works) warns about. Write the baseline down now: how often the failure happened before the change.

Compare your result with the two plugins that do this at scale. [Peanut Gallery](https://github.com/stevekinney/peanut-gallery) (version 0.14.0 or later; `claude plugin list` shows what you have) has a `retrospective` skill that names the earliest catching check and replays a proposed prevention against the real cases. [Historian](https://github.com/stevekinney/historian) has `process-retrospective`, which reads its saved evidence for what caused rework and tracks each change with a success measure and a dated outcome.

Build the small version first. Then you will know what the plugins are doing for you.

Next, hand the date to a scheduled task. [Schedule a review of one change](routines-and-schedules.md#schedule-a-review-of-one-change) shows how.
