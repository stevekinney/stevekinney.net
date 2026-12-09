---
title: Independent Code Review
description: Review a change against its issue, not the author's summary. Give a fresh reviewer the contract, get a verdict per criterion, and check findings before acting.
---

The session that wrote the code is the worst reviewer of it. It remembers what it meant, so it reads what it meant. Asking it "does this look right?" is proofreading your own email.

The opposite failure arrives with a review bot. You push, and twelve comments come back. Two matter. Nothing tells you which, because the bot never saw the issue: a rename suggestion and a lost-data bug get the same tone.

The fix for both is to review against the contract, meaning the issue's acceptance criteria. A fresh reviewer returns a verdict per criterion, and every bot comment gets held against the same list. Set this up before the first build, so every candidate a worker hands back goes through it on the way to `main`. The examples use the second issue in the queue, "A captured task survives reload," and [the persistence build](persistence-check.md#review-it-then-save-the-checkpoint) is where we walk one candidate all the way through.

![A review pipeline in two bands. In the first, a packet for a fresh session holds the issue, base and candidate revision, diff and check results, and leaves out the author's summary. It feeds a verdict per criterion, which is one of met, not met, unverifiable or due later. The arrow from the verdicts leads to a second band that runs left to right: verify each finding, add reviewers when there is a pull request, triage bot comments, and record the outcome on the issue.](assets/independent-code-review-pipeline.svg)

## Give the reviewer the contract

Open a new session. A new agent name inside the old conversation isn't a fresh context. A second model family, reached [from Claude Code](claude-code-and-codex-together.md#calling-codex-from-claude-code), also buys errors that don't line up with the author's. Hand it a packet, and leave out the author's summary of its own work.

```text
Review this change against the issue. You are read-only: do not edit files,
reply to anyone, or run anything that writes.

Issue: <the full text of "A captured task survives reload", with every
acceptance criterion and the delivery boundary>
Base revision: <full commit the branch started from>
Candidate revision: <full commit under review>
Diff: <the diff between them>
Check results: <the exact command, exit code and output of each check the
worker ran, plus the same check against the in-memory variant>

If any check result names a different revision than the candidate, say so.
```

The check results are the part people skip. With only a diff, the reviewer guesses whether the tests ran, and it guesses "yes." With the output, a stale receipt is something it can notice.

## Ask for a verdict per criterion

A reviewer asked to "review the change" returns an essay. Ask for one verdict per criterion, from a fixed set: **met** (the evidence shows it holds on this revision), **not met**, **unverifiable** (nothing shows either way, so name the missing observation), or **due later** (it belongs to another issue, or to a step that comes after this review).

```text
For each acceptance criterion, return one verdict: met, not met, unverifiable,
or due later. Cite the evidence each verdict rests on: a check result, a line
of the diff, or the missing observation. Then list any change in the diff that
affects behavior the issue did not ask for. Rank only findings that could
change the decision to merge. If everything is met, say so; do not invent
objections.
```

Here is a prepared example for the persistence candidate, not a real run. Hosted accounts are outside this ticket's boundary, so a criterion about them would come back as due later. So do two lines of the boundary itself, "independently reviewed" and the tag: this review is the first, and the tag follows it.

| Criterion                                                        | Evidence                                                      | Verdict                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------ |
| The task store starts with no "Organize a meetup"                | Fixture log shows 0 matching rows, for the candidate revision | met                                  |
| The new row appears on capture                                   | The recorded run shows one row after submit                   | met                                  |
| Exactly one matching row remains after reload                    | The only post-reload receipt names the previous revision      | unverifiable: rerun on the candidate |
| The row is still completed after the second reload               | The same receipt, from the previous revision                  | unverifiable: the same rerun         |
| The implementation adds an automated case for those observations | The diff touches no test file                                 | not met                              |

The same review should flag that the diff deletes every task older than thirty days whenever the list loads. The reload check is green and can't see that, because its only task is seconds old, which is exactly what a diff-only reviewer waves through.

## Verify findings before you act

A finding is a claim, so check it like one. Reviewers cite lines that don't say what they claim, or describe a race the code can't have. Give a second agent each finding and the code it cites, and ask one question.

```text
Here is one finding and the file and lines it cites. Open the code. Say whether
the behavior described is present, with the lines that show it. If you cannot
confirm it from the code, say "not confirmed" and stop. Do not look for other
problems.
```

Drop what isn't confirmed, and keep the list of what you dropped.

## Save the reviewer as a subagent

Pasting three prompts works for one candidate. By the third, you'll drop a line—usually the one about revisions—and nothing will tell you. So before the first build, we'll save the reviewer as a project subagent called the **stickler**: a reviewer that holds a change to its issue, criterion by criterion, and can't touch the code.

The three sections above still hold. The issue is the contract, the author's summary stays out, a check result counts only for the revision it ran at, every criterion gets one of four verdicts, and a finding gets checked before anyone acts on it. What the definition replaces is the pasting. The instructions live in one file, Claude Code enforces the tool list, and the only thing you send each time is the packet.

Create `.claude/agents/stickler.md`:

```markdown
---
name: stickler
description: Checks a finished change against its issue before it merges, one verdict per acceptance criterion. Use it when you have the issue, the base and candidate revisions, the diff and the check results. Not for judging code quality, hunting bugs the issue never mentions, or reviewing work still in progress. Never edits.
tools: Read, Grep, Glob
model: opus
effort: high
---

You review one change against one issue. The issue is the contract. You did
not write the change, and nobody has told you what its author thinks of it.

The caller gives you the full text of the issue, the base and candidate
revisions as full commits, the diff between them, and the check results: for
each check, the command, the revision it ran at, its exit code and its output.
If the issue, either revision or the diff is missing, stop. Name what is
missing and end with the line "Stickler: no review, missing <what>". If the
check results are missing, say so first and go on, but nothing that needs a
check can be met.

The diff is your record of what changed. The files on disk may be at another
revision, so read them only for context, and name the file when you do.

Before judging anything, list the criteria. Each line of the issue's expected
observation, each thing its check requires, and its delivery boundary is one
criterion. Number them in the order the issue gives them.

Give each criterion exactly one of four verdicts:

- met: a check result on the candidate shows it holds, a verified failure
  witness proves the required check catches the named defect, or the criterion
  is about the code itself and a line of the diff shows it.
- not met: the evidence shows it does not hold.
- unverifiable: nothing shows either way. Name the observation that would.
- due later: it belongs to another issue, or to a step after this review.

Cite what each verdict rests on: a check result, a file and line of the diff,
or the missing observation. A passing suite is evidence only for what its
tests assert.

For a check of the candidate's behavior, require the candidate revision. If
the result names another revision or names none, write "Revision mismatch:"
and give both revisions. That result cannot establish candidate behavior.

A failure witness is a separate, labelled result. Require the variant's
revision, the diff from the candidate to that variant, and the same check and
fixture. Use it only to judge whether the check catches the named defect.
If the diff changes the check or adds an unrelated change, or the check
fails for a different reason, that run does not establish the witness.

Then list each change in the diff that affects behavior the issue did not ask
for, with its file and line. Rank only findings that could change the decision
to merge. If everything is met, say so. Do not invent objections.

You are read-only. Do not edit files, reply on the issue, or run anything that
writes. Your tools can't do any of those, and the review needs none of them.

End with exactly one line in this form, with your verdict counts and the first
seven characters of the candidate revision:

Stickler: <n> met, <n> not met, <n> unverifiable, <n> due later at <hash>
```

Four choices in there carry the weight.

- **Tools**: `Read, Grep, Glob`, the same allowlist as the ready reviewer. There's no `Edit`, no `Write`, and no `Bash`, because [a shell can write files](subagent-configuration.md#gotchas). The allowlist is what stops it from writing, not the paragraph that asks it not to. The price is that it can't run `git diff`, so the session that calls it pastes the diff in.
- **The diff as the record**: `Read` sees the working tree, which may be at a different revision. A criterion about the candidate's behavior needs a check result on the candidate. The deliberately broken variant has its own revision and proves what the check catches.
- **Model and effort**: A verdict is judging work, where [nothing checks the checker](subagent-configuration.md#choosing-a-model-per-stage), so it gets `opus`. It gets `effort: high` because the input is narrow and the reading has to be careful. The `model` line is only [the second place Claude Code looks](subagent-configuration.md#which-model-a-subagent-runs-on), so check `/tasks` the first time it runs.
- **The last line**: It's fixed so you can see that your stickler answered. If the main agent writes a review itself instead of delegating, or a different agent named stickler answers—one in your user folder or a plugin, say—the line won't be there.

Commit the file, so every checkout gets the same reviewer.

Then send it a change. Use a new session, not the one that built the candidate. A new agent name inside the old conversation still isn't a fresh context: the main agent writes the subagent's brief, and a builder can't help writing what it meant into that brief. A fresh main session has nothing to add but the packet.

```text
Use the stickler subagent to review a change. Pass it the packet below exactly
as written, with the diff added, and nothing of your own: no summary of the
change and no opinion of it.

Issue: <the full text of "A captured task survives reload", with every
acceptance criterion and the delivery boundary>
Base revision: <full commit the branch started from>
Candidate revision: <full commit under review>
Candidate check results: <for each check: its command, revision, exit code
and output>
Failure witness: <the in-memory variant's revision, its diff from the
candidate, the fixture, and the same check's command, exit code and output>

For the diff, run `git diff <base>..<candidate>` and pass its complete output.
Run nothing else. Show me the stickler's report unedited, down to its last
line. Do not fix anything, and do not comment on the issue.
```

That's the packet from [Give the reviewer the contract](#give-the-reviewer-the-contract), without the instructions, which now live in the file. The last two lines matter as much as the packet. A main agent that summarizes the report can drop the last line, and one that's free to fix things will start before anyone has checked a finding.

The stickler believes its own findings, so the check from [Verify findings before you act](#verify-findings-before-you-act) goes to someone else. For each finding that could change the decision to merge, send this from the same session:

```text
Here is one finding from the stickler's report: <the finding, with the file
and lines it cites>. Start a fresh subagent that is not the stickler. Give it
only the finding and the instruction below, nothing else from the review.

Here is one finding and the file and lines it cites. Open the code at
<candidate revision>. Say whether the behavior described is present, with the
lines that show it. If you cannot confirm it from the code, say "not
confirmed" and stop. Do not look for other problems.

Show me its answer unedited. Change nothing.
```

The record on the issue doesn't change, and its verdict counts come straight from the stickler's last line.

What you just built is the small version. The [stickler in Exemplar Subagents](exemplar-subagents.md#stickler) adds a step worth stealing later: it writes its checklist from the requirements before it sees the code, so the code can't shape the list. The [referee](exemplar-subagents.md#referee) hands down a verdict each round instead of once. Peanut Gallery's `review` skill, its `stickler` reviewer and its `/peanut-gallery:review-change` workflow are the grown-up version, so read [Peanut Gallery](https://github.com/stevekinney/peanut-gallery) after you've built the small one.

## Add pull request reviewers

If the candidate is on a pull request, the review has a home there. [Request a review](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/requesting-a-pull-request-review) from a person or team in the Reviewers sidebar, and use the re-request icon after you push a fix. A review is a comment, an approval, or a request for changes, and administrators can [require approvals before merging](https://docs.github.com/en/pull-requests/reference/pull-request-reviews). Automated reviewers, such as GitHub Copilot code review, are requested the same way and need a plan that includes them.

One rule matters more than the setup. If the issue says a reviewer is required, no other reviewer stands in for it. When it can't run, the gate holds. Another model approving in its place is a different gate, and you've quietly changed the contract.

## Triage bot comments

For each comment, ask which acceptance criterion or concrete behavior it affects.

| The comment says                          | It affects                            | Do this                                                  |
| ----------------------------------------- | ------------------------------------- | -------------------------------------------------------- |
| Reload could duplicate the row            | The "exactly one row" criterion       | Fix it, add the case to the check, reply with the commit |
| Old tasks are deleted on load             | Stored data the issue never mentioned | Fix it, reply with the commit                            |
| The test never counts rows before capture | The starting-state criterion          | Add the count, reply with the commit                     |
| Rename `data` to something clearer        | No criterion or behavior              | Reply with the reason, resolve it                        |
| Add retry logic to the save               | Nothing the issue asked for           | Reply that it's out of scope, resolve it                 |

Every comment gets a reply and ends resolved. A reply such as "Fixed in `a1b2c3d`" or "Out of scope: the issue covers local behavior only" tells the next reader the comment was read.

## Record what changed after review

Write it on the issue.

```text
Review of <candidate revision>
Verdicts: 2 met, 1 not met, 2 unverifiable, 0 due later
Changed because of review: reran the reload check on the candidate; added the
  automated case; removed the code that deleted old tasks
Dropped: 1 finding, not confirmed in the code
Final revision: <full commit>
```

If review never changes anything, either the work was perfect or the review was decoration. This record is how you tell. [Agent reviewers](verification-and-evidence.md#agent-reviewers) makes the longer case for a fresh context, and [the delivery loop](delivery-loop.md#close-out-with-evidence) reads this record at closeout.

Next, [hand the first Ready issue to a fresh session](handing-off-a-ready-issue.md).
