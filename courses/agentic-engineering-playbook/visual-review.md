---
title: Visual Review with Galleries and Recordings
description: "Review interface work without many dev servers: capture named flows in known states, publish a gallery per revision, and record what a still can't show."
---

Say you have six branches that each touch the Inbox. To review them, you open six dev servers, or you read six descriptions. Both are bad. The servers fight over ports and start in whatever state the last click left behind. The descriptions were written by the session that built the screen, and that is the least reliable evidence there is. It remembers what it meant to build.

The fix is cheap: a small skill that captures the same flows in the same starting states, and writes down what it captured. Then a reviewer opens a link to a page of images instead of a server. This is the interface half of [verification and evidence](verification-and-evidence.md#turn-a-screenshot-into-a-review), and it's the step where "looks right" has to turn into something you can check.

![A loop in two rows. The top row runs left to right: a named flow and state, the capture skill that starts its own server, one record per screenshot stamped with the revision, and a gallery per issue and revision. A red branch above shows that when the skill cannot reach the state, it stops and writes the record as unverified. The bottom row runs right to left: judge cold, mark it up, recapture the same state, which loops back to the skill.](assets/visual-review-capture-to-gallery.svg)

## Name the flows and the states

Start from the design rows you wrote in [Carry the states into tickets](design-language-and-prototype.md#carry-the-states-into-tickets). Each row names a state and something you can see. Turn them into a short list that the skill can follow.

| Flow       | Starting state                  | What the capture shows                                                        |
| ---------- | ------------------------------- | ----------------------------------------------------------------------------- |
| Add        | Empty Inbox                     | The empty message, then one row after adding "Confirm the meetup start time." |
| Reload     | One task added                  | Exactly one matching row after a reload                                       |
| Complete   | "Organize a meetup" open        | The row after keyboard completion, with focus visible                         |
| Long title | The long community-center title | The title wraps and the completion control stays reachable                    |

Capture each at two widths: 1280 pixels for desktop and 390 for a phone. Pick one theme and keep it.

## Build the capture skill

Write a small project skill (see [Skills](skills.md)) that drives [Playwright](https://playwright.dev/docs/screenshots) through those flows. Playwright can set the width with `page.setViewportSize` and the theme with the `colorScheme` option, and `page.screenshot` takes a `path`. The `colorScheme` option only moves an app that follows the system setting. One that switches themes with a class needs the class set too.

The skill has one job and one refusal. The job is to start each flow from a named state and write one record per capture. The refusal is the important part: it must not capture from whatever state the dev server happens to be in. If it can't put the task store into the named starting state, it stops and says so. It also must not trust a port it didn't open. Have it start the dev server from this checkout itself and stop if something already answers on that port, because a stale server from another branch would be recorded under this checkout's revision. Playwright's `webServer` block does both when [`reuseExistingServer` is off](portless.md#give-browser-tests-their-own-state).

The agent can't see this page, so the flows go in the prompt.

```text
Create a project skill called capture-flows. It captures four flows, each from
a named starting state:

- Add: from an empty Inbox, add "Confirm the meetup start time." Capture the
  empty message, then the one row.
- Reload: with that one task added, reload. Capture the one matching row.
- Complete: with "Organize a meetup" open, complete it by keyboard. Capture the
  row with focus visible.
- Long title: with one task titled "Check whether the community center can host
  the meetup on a Thursday evening.", capture the wrapped title and its
  completion control.

For each flow, reset the task store to the starting state, open the app at 1280
and at 390 pixels in the light theme, run the flow, and save a screenshot.
Start the app yourself from this checkout, and stop if something already
answers on its port. Write one record per screenshot in this format, with the
actual revision from `git rev-parse HEAD`. If you cannot reach the starting
state, write the record as unverified and say why. Never capture from a state
you did not set.

candidate | screen and state | viewport and theme | fixture / artifact | observed behavior | passed, failed, or unverified
```

A finished record looks like this:

```text
3f9c2ab | Inbox, long title | 390 px, light | long-community-center-title / long-title-390.png | title wraps to three lines, completion control visible, no horizontal scroll | passed
```

## Publish a gallery per issue and revision

A gallery is one page with every capture, a heading that names the issue and the full revision, and the records beside the images. A reviewer opens a link. It lives wherever your reviewers already look: a pull request comment, a CI build artifact, or the issue. Write the revision `git rev-parse HEAD` prints at the top of the page, and check that it matches the branch you are reviewing. A gallery for the wrong revision is worse than none, because it looks like evidence.

> [!NOTE] Cloudflare-specific: a link for every capture
> An image in a comment needs a URL, and so does a clip. [Bucket Brigade](https://github.com/stevekinney/bucket-brigade) is a Worker and a `bb` command that store each screenshot or recording in an [R2](https://developers.cloudflare.com/r2/) bucket and give it a permanent link. The general idea is a place for captures that outlives the branch and the CI run. Any object store that serves public links does the same job.

## Compare matched pairs

A before and after only means something when everything but the change matches: same state, same width, same theme, same fixture. If the "after" is a completed row at 1280 and the "before" is a long title at 390, you've compared two screens, not two revisions. Have the skill refuse mismatched pairs and say which field differs.

Judge each capture on its own first. Look at the after image cold and write down what you see before you look at the before. Otherwise your eye finds the difference you were told to find and misses the one you weren't.

## Mark it up and send it back

When something is wrong, mark up one screenshot in [CleanShot X](https://cleanshot.com/): circle the place your eye got stuck. Then send it to the coding agent with the screenshot and one sentence, written in terms of the screen.

```text
At 390 px with the long community-center title, the completion control drops
below the title and I can't tell which row it belongs to. Keep it aligned with
the start of the title. Commit the fix, then recapture the same state, width,
and theme and add the new record.
```

"Make it nicer" gives the agent nothing. A sentence about the screen gives it a state, a width, and an observation to aim at. Save the original, the markup, and the recapture together, and check that the recapture's record names a newer revision than the one you marked up. That check is why the prompt says to commit first. In a dry run without those words, the agent recaptured before it committed. The new record named the commit under the fix and flagged it as having uncommitted changes, so no revision held what the screenshot showed.

## Record what a screenshot cannot show

A still can't show focus moving, a transition, or what happens between add and reload. For those, record a short clip of the whole path: add a task, reload, complete it by keyboard. Playwright records video when you create a context with the `recordVideo` option and a `dir`, and the file is saved after you close the context. Store the clip beside the screenshots, and name the revision and the starting state in the record, the same as you do for a still.

| Step                                | What you should see in the clip                   |
| ----------------------------------- | ------------------------------------------------- |
| Add a task                          | The field clears and focus is where you expect it |
| Reload                              | The same single row comes back                    |
| Press `Tab` until the row's control | A visible focus ring                              |
| Complete with the keyboard          | The row changes state without a jump              |

To trim dead time, [ffmpeg](https://ffmpeg.org/) can cut a segment by start and duration.

```sh
ffmpeg -i <recording> -ss 2 -t 12 <trimmed-recording>
```

Placed after the input, `-ss` skips to the start and `-t` stops after that many seconds. That re-encodes the clip, which is slower but cuts where you asked. Adding `-c copy` skips re-encoding, but then the cut can only land near a seek point. If you want narration, [ElevenLabs](https://elevenlabs.io/) can voice a script you write. It's optional, and the revision and starting state matter more than the voiceover.

## What Loupe adds

[Loupe](https://github.com/stevekinney/loupe) is the grown-up version of this idea, so build yours first and then compare. It captures pages headless in a real browser, runs measured checks (does the page overflow, is the control visible), and makes you judge each capture cold before comparing. Its `ui-verify` skill does the capture and verification, `ui-rules` guides the code you write, and the read-only `ui-reviewer` reads the captures in a fresh context. Its default widths are 375 and 1280 pixels, so set 390 when you want to match the course. It does not publish a gallery per issue, mark up a screenshot, or record video. Those pieces are yours.

```sh
claude plugin marketplace add 'stevekinney/agent-plugins#main'
claude plugin install loupe@stevekinney --scope project
```

Loupe's report ends with what was not verified, and yours should too. When there are no captures for a design row, report that row as unverified. Never write that it looks right from the source, because the source can't show a wrapped title.

When a ticket goes to [a reviewer](independent-code-review.md#give-the-reviewer-the-contract), hand it the gallery link along with the diff.

Next, the Inbox goes live. [Cloudflare Wrangler](cloudflare-wrangler.md#before-the-first-deploy) starts with what has to be settled before the first deploy.
