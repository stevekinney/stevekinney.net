---
title: A Persistence Check That Can Fail
description: Prove a saved task survives a reload. Start from an empty store, count rows, watch the check fail against an in-memory variant, then walk the app by hand.
---

"It saves" is the claim agents most often report as done without it being true. The row appears. The test is green. You reload the page and the list is empty, because the test looked at the screen and the screen was reading memory.

The fix is not a smarter test. It's a test you have _seen fail_. A check that has only ever passed hasn't told you anything yet. This step starts from `local-list`, where a reload empties the Inbox, and gets Alex's "Organize a meetup" task to the `persistent-list` checkpoint (see [what each checkpoint has to prove](narrowleaf-steel-thread.md#what-each-checkpoint-has-to-prove)) with a check that distinguishes a saved task from a task that merely looks saved.

## Start from zero

The check begins with the meetup task _absent_ from a disposable task store. A test that starts from whatever the last run left behind proves nothing: if the row is already there, a save that does nothing still passes.

This is the second ticket in [the Linear project](planning-and-task-contracts.md#set-up-the-linear-project), the one "Open the local Inbox" was blocking:

```text
Title: A captured task survives reload
Caller: Alex, using the local Inbox in a fresh browser profile.
Starting state: The task store contains no task named "Organize a meetup."
User action: Capture "Organize a meetup" and reload the page. Then complete
  the task and reload again.
Expected observation: The new row appears on capture and exactly one matching
  row remains after each reload. After the second reload it is still completed.
Check: Launch the local app against an empty disposable store. Take the user
  action above and count the matching rows before capture, after capture, and
  after the first reload. After the second reload, confirm the one row is
  still completed. Record the exact dev command and URL with the result. The
  implementation adds an automated case for those same observations.
Failure witness: The in-memory variant shows the row on capture and loses it on reload.
Delivery boundary: Local behavior demonstrated on the candidate, independently
  reviewed, and tagged `persistent-list`. Hosted accounts and deployment are
  separate work.
```

The automated case is a browser test, and nothing so far has installed a browser test runner. [Playwright](https://playwright.dev/docs/intro) is the one in [our stack](narrowleaf-stack.md), and `pnpm create playwright` adds it to an existing project. Run it yourself before you hand the ticket over, because it asks a few setup questions. Its [`webServer`](https://playwright.dev/docs/test-webserver) setting holds the command that starts the app for the tests and the URL to wait for, and that command is where the test's own empty store comes in.

Hand the ticket to the worker the way [Handing a Ready Issue to a Fresh Session](handing-off-a-ready-issue.md#assemble-the-cold-start-packet) describes, and add this:

```text
Add the automated case for this ticket. It must create its own empty store,
never reuse the one the development server uses, and fail with a message that
names which count was wrong and when. Then build the throwaway in-memory variant
the ticket calls the failure witness, run the same case against it, and show me
the failure. Report the commands, the counts you saw, and the revision.
```

Tasks move to the server in this ticket, so the ownership rule starts here: every task function takes its owner from the one resolver. [One ownership rule for both paths](seeded-development-user.md#one-ownership-rule-for-both-paths) has the audit prompt.

> [!NOTE] Cloudflare-specific: local binding state
> [Wrangler](https://developers.cloudflare.com/workers/wrangler/) and the Cloudflare Vite plugin keep local binding state under `.wrangler/state`, so deleting that folder resets the store, and the plugin's `persistState` option takes a `path` to move it. Narrowleaf’s User Durable Object creates its schema when it first opens the fresh store. If you chose D1 for a different project, reapply that database’s local migrations after resetting its state. On a hosted Node.js server the same idea is a scratch database file or schema created for each test run.

## Watch it fail against memory

Now run the _same_ check against a variant that keeps tasks in memory. Cheap way to build it: on a throwaway branch, ask the agent to replace the task store with one that holds tasks in page state only, and to print a loud line in the terminal saying so. Same fixture, same case, no other change. The `local-list` checkpoint kept its tasks in the page too, but it predates the check, so build the variant from the candidate.

Add the meetup task, then reload. The variant should show one row after capture and zero after reload. That red is the evidence. Delete the branch afterwards; it exists to be thrown away.

That run stops at the first reload, so it never reaches the completion check. Give that one its own red. Keep the stored rows, put completion back in page state, and run the case once more: it should pass every count and fail on "still completed."

Be picky about _why_ it failed. If the server never started, you learned nothing about persistence. And if the variant holds tasks in a variable on the server instead, a reload will keep them, because the server stayed up. That variant only fails on a restart, so the check you just ran can't tell it from the real thing. This is the same move as the [mutation gate](patterns-for-proving-it-works.md#mutation-gate), done by hand, and it is the "test the judge" idea in [Protecting the oracle](verification-and-evidence.md#protecting-the-oracle).

![A grid compares one check across three stores at two moments. The real task store holds one row after capture and one after reload. The page-state variant holds one row after capture and zero after reload, marked in red as the evidence to save. The server-variable variant also holds one row after reload because the server stayed up, so the check cannot tell it from the real store. Only a restart fails it.](assets/persistence-check-three-stores.svg)

## Count the rows

Assert a count, not "a row is there". [Playwright's](https://playwright.dev/docs/api/class-locatorassertions) `toHaveCount` on the locator for the matching rows does it, and it retries until the number settles. Count three times.

| When           | Expected | What a wrong count tells you                                                                                                                     |
| -------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Before capture | 0        | Not zero: a leftover row from another run. The check started dirty and proves nothing                                                            |
| After capture  | 1        | Two: a double submit, such as a handler wired twice                                                                                              |
| After reload   | 1        | Zero: not persisted. Two: the double insert was saved. One that isn't the row you typed: a leftover row, standing in for a save that did nothing |

A check that only opens the first row and compares its title passes with two rows on the page. Counting is what closes that.

The ticket's last observation isn't a count. After the three counts, the case completes the task, reloads once more, and checks that the one row is still completed.

## Walk the app by hand

The automated case can't replace a person using the app, and [matching the evidence to the claim](verification-and-evidence.md#match-the-evidence-to-the-claim) means "it works" needs more than a green run. Do this once on the candidate, in a fresh browser profile, against an empty store. Empty means no rows, not no schema: the note above has the command that puts the schema back.

| Step                                                                                   | Expected observation                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Open the URL the dev command prints                                                    | Empty Inbox with its empty state                                         |
| Type "Organize a meetup" and submit once                                               | One row appears                                                          |
| Reload                                                                                 | Still exactly one row                                                    |
| Reach the completion control with `Tab` alone, and complete the task with the keyboard | The row shows completed, and you could see where focus was the whole way |
| Reload                                                                                 | One row, still completed                                                 |
| Add "Confirm the meetup start time." and reload                                        | Both rows are present, and nothing is duplicated                         |

Write down the dev command and URL you used, and the revision you walked.

> [!WARNING] The test that quietly reuses your dev server
> [Playwright's](https://playwright.dev/docs/test-webserver) `webServer` block takes `reuseExistingServer`, and the common `!process.env.CI` setting means a local run attaches to a development server that is already running, along with its data. The case then starts from your leftover rows, not from zero. The count before capture is what catches it. Give the browser tests their own server and their own empty store. [Portless](portless.md#give-browser-tests-their-own-state) shows the full setup later in the workshop.

## Catch the mistake earlier

Some of what you just saw didn't need a test at all. A rule or a type can reject it before any browser opens:

- A write whose promise is never awaited: the screen updates, the save races the reload.
- Task queries scattered across route files instead of one module that talks to the task store.
- An owner value built from a raw string in the request, which matters again at [sign-in](sign-in-and-authorization.md#derive-the-owner-from-the-session).

[Rules worth adding for Narrowleaf](linting-for-agents.md#rules-worth-adding-for-narrowleaf) has each rule and what the agent sees when it trips. The general rule set lives in [Lint Rules for Agent-Edited Code](lint-rules-for-agent-edited-code.md). A double submit, a stale fixture and a missing reload are still the count's job.

Save the result: the revision, the command, the three counts, the completed state after the second reload, and the failing run against the variant.

## Review it, then save the checkpoint

Send the candidate through [the independent review](independent-code-review.md#give-the-reviewer-the-contract) you set up before the first build, with this ticket as the issue and the saved result in the check results. Fix what it confirms, and [write the record on the issue](independent-code-review.md#record-what-changed-after-review).

Then save the checkpoint in your workshop repository [the way the first one was saved](seeded-development-user.md#save-the-checkpoint). If the final revision sits on a branch, merge it: `git switch main`, then `git merge <branch>`. Then push `main`, tag the commit, and push the tag:

```sh
git push origin main
git tag persistent-list
git push origin persistent-list
```

`git rev-parse main origin/main persistent-list` should print the same commit three times. Then mark "A captured task survives reload" Done in Linear. The review's record is already on it.

Next come [real users](sign-in-and-authorization.md), and that change goes through this same review before it deploys.
