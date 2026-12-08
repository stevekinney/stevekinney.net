---
title: Independent Code Review
description: Review a change against its issue, not the author's summary. Give a fresh reviewer the contract, get a verdict per criterion, and check findings before acting.
---

The session that wrote the code is the worst reviewer of it. It remembers what it meant, so it reads what it meant. Asking it "does this look right?" is proofreading your own email.

The opposite failure arrives with a review bot. You push, and twelve comments come back. Two matter. Nothing tells you which, because the bot never saw the issue: a rename suggestion and a lost-data bug get the same tone.

The fix for both is to review against the contract, meaning the issue's acceptance criteria. A fresh reviewer returns a verdict per criterion, and every bot comment gets held against the same list. We'll use the persistence ticket and the candidate it produced, both from [A Persistence Check That Can Fail](persistence-check.md#start-from-zero).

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

Drop what isn't confirmed, and keep the list of what you dropped. The [stickler subagent](exemplar-subagents.md#stickler) already works clause by clause, and the [referee](exemplar-subagents.md#referee) hands down a verdict each round. Peanut Gallery's `review` skill, its `stickler` reviewer and its `/peanut-gallery:review-change` workflow are the grown-up version, so read [Peanut Gallery](https://github.com/stevekinney/peanut-gallery) after you've built the small one. It needs version 0.14.0 or later; `claude plugin list` shows yours.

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
Verdicts: 2 met, 1 not met, 2 unverifiable
Changed because of review: reran the reload check on the candidate; added the
  automated case; removed the code that deleted old tasks
Dropped: 1 finding, not confirmed in the code
Final revision: <full commit>
```

If review never changes anything, either the work was perfect or the review was decoration. This record is how you tell. [Agent reviewers](verification-and-evidence.md#agent-reviewers) makes the longer case for a fresh context, and [the delivery loop](delivery-loop.md#close-out-with-evidence) reads this record at closeout.

Then save the checkpoint [the way the first one was saved](seeded-development-user.md#save-the-checkpoint). If the final revision sits on a branch, merge it: `git switch main`, then `git merge <branch>`. Then push `main`, tag the commit, and push the tag:

```sh
git push origin main
git tag persistent-list
git push origin persistent-list
```

`git rev-parse main origin/main persistent-list` should print the same commit three times. Then mark "A captured task survives reload" Done in Linear. The record above is already on it.

Next come [real users](sign-in-and-authorization.md), and that change comes back through this same review before it deploys.
