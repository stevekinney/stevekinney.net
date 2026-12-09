---
title: Narrowleaf's First Release
description: 'Alex adds a task, reloads, and completes it. Three checkpoints carry that one journey from a local list to a private, live one.'
---

A to-do list is the demo every tool gets right in ten minutes. Ask an agent for one and it looks finished before your coffee cools.

The trouble starts after that demo. The list lives in memory, so a reload empties it. There is one user, so nobody knows what a second one can see. It runs on your laptop, so nobody knows whether it runs anywhere else.

Alex is the person using Narrowleaf in every walkthrough, and [Narrowleaf Product Requirements](narrowleaf-product-requirements.md) describes the whole product.

We'll start with a **steel thread**: the smallest journey that reaches the running system, built visibly first and then carried through storage, sign-in, and deployment.

Our thread is this. Alex adds "Organize a meetup" to the Inbox, reloads the page, and completes the task. We do it first locally, as a [seeded development user](seeded-development-user.md) with no sign-in screen, then with a real sign-in at the production URL.

## One task, three checkpoints

We carry that task through three checkpoints. You tag each verified revision in your workshop repository. A fourth tag, `first-upgrade`, marks the continuation after the release.

![Four rows pair each exercise with the tag you create. Open the local Inbox ends at local-list. A captured task survives reload ends at persistent-list. Deploy a private task list ends at private-list, the first release. Prepare storage for next actions ends at first-upgrade.](assets/narrowleaf-steel-thread-checkpoints.svg)

| Checkpoint        | What Alex does                                                       | What is real underneath                                            | What is still missing                                            |
| ----------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `local-list`      | Opens a polished Inbox, adds a task, completes one with the keyboard | The screen and its behavior                                        | Storage, sign-in, a live URL                                     |
| `persistent-list` | Starts with no tasks, adds "Organize a meetup" once, reloads         | The task store: one row survives the reload, on the reviewed build | Other users, sign-in, a live URL                                 |
| `private-list`    | Signs in at the live URL, adds, reloads, completes                   | Owner isolation, real sign-in, a deployed revision                 | Clarify and Focus (the later screens), anything beyond the Inbox |

The first release ships at the `private-list` checkpoint. When we write the work down in Linear, four issues carry the thread, and each ends at a checkpoint: "Open the local Inbox" at `local-list`, "A captured task survives reload" at `persistent-list`, "Deploy a private task list" at `private-list`, and "Prepare storage for next actions" at `first-upgrade`. [Write the first ticket](planning-and-task-contracts.md#write-the-first-ticket) shows how to write that boundary down.

## Why the thread is this small

The first release needs six things: a polished Inbox, quick capture, completion, persistence, private accounts, and a live URL. The first three are a screen; the other three are production concerns.

Alex never chooses a project, sets a due date, or clarifies anything. Clarify is where you decide what a capture means; Focus is the list of what you can do now. In the first release an Inbox item is a plain task you can check off. The full product treats a capture and an action as different things. The first upgrade prepares the storage. Clarify gives Alex the first way to turn a capture into a separate action.

In the room, I ask people to sort five plausible requests into "first visible screen," "needed for production," or "later."

| Request                                                   | Where it lands        |
| --------------------------------------------------------- | --------------------- |
| Type "Organize a meetup" and see a new row                | First visible screen  |
| Mark a task complete using the keyboard                   | First visible screen  |
| Return to the task after a reload                         | Needed for production |
| Sign in and see your own private tasks                    | Needed for production |
| Turn the capture into a project and suggest a next action | Later                 |

Reloading is the one people argue about: it looks like a screen concern, but it needs a place to keep data.

Persistence forces a task store. Private tasks force sign-in and ownership. A live URL forces a deployment you can verify. Clarify and Focus force none of that, so they wait.

## What each checkpoint has to prove

Each checkpoint needs a check and the wrong result it has to catch. Later lessons carry the how.

### Local list

For the `local-list` checkpoint: type, press `Return`, see the row, tab to the completion control, complete it. Then walk the three cases a demo skips:

- The long title "Check whether the community center can host the meetup on a Thursday evening." at phone width (about 390 px): it wraps, the completion control stays reachable, and the page doesn't scroll sideways.
- An empty list, where the first action is the capture field.
- A populated list, where completing one task leaves the others alone.

The wrong result looks fine in a desktop screenshot and breaks on a phone. [Walk the states together](design-language-and-prototype.md#walk-the-states-together) is where we walk them on the prototype, and [Build the Inbox](seeded-development-user.md#build-the-inbox) is where the screen gets built.

Tasks live in the page at this checkpoint, so a reload empties the list. The Inbox already opens as Alex, the seeded user, with the owner resolved on the server and no sign-in screen. Tag the build that passes the walk and the owner test `local-list`.

### Persistent list

For the `persistent-list` checkpoint, start with "Organize a meetup" absent. Add it once. Reload. Count the rows: exactly one. Run it on the build that passed review.

The wrong result is a row that shows up on capture and vanishes on reload because tasks live in memory. So the same check has to _fail_ against a variant that keeps tasks in memory. A check that passes both is measuring the screen, not the store. It's the same habit as [Match the evidence to the claim](verification-and-evidence.md#match-the-evidence-to-the-claim): the proof has to fit the claim. [A Persistence Check That Can Fail](persistence-check.md) builds this check and its failing variant.

### Private list

The `private-list` checkpoint takes three checks:

- Sam sees Sam's own tasks, is denied Alex's known task, and Alex's record is unchanged. Sam is a second, synthetic user. One wrong result is a handler that trusts the task ID the caller supplies. The other is a refusal that comes from an invalid session. Sam's own list has to succeed in the same run, so you know the denial is about ownership and not a broken sign-in. [Test with Alex and Sam](sign-in-and-authorization.md#test-with-alex-and-sam) runs it.
- The deployed revision is the one that was reviewed. An address bar tells you the origin, not the version. The right URL can serve last week's build. [Match the deployed revision](cloudflare-wrangler.md#match-the-deployed-revision) shows how to tell.
- A real sign-in at the live URL adds the task, reloads, and completes it. Isolation proves the boundary; this proves the pieces work together. That walk is the [live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check).

## The first upgrade

The `first-upgrade` checkpoint changes the schema around data that already exists. Open tasks are already in the Inbox. Add an empty `next_actions` table with a link back to the original capture, and keep the task rows as they are.

![A populated copy contains an open Inbox task and a completed task. Two upgrade runs leave both rows unchanged and add an empty next_actions table. A warning shows how duplicate rows would expose a broken migration.](assets/narrowleaf-steel-thread-migration-rows.svg)

Run the upgrade twice against the same populated copy. The task rows must match the original snapshot, including IDs, status, and completion timestamps. The new table stays empty both times. Rehearse the previous Worker against that upgraded schema in preview before you tag the live revision. [Ship the first upgrade twice](delivery-loop.md#ship-the-first-upgrade-twice) has the fixture and the two runs.

After the upgrade, "Organize a meetup" is still open in the Inbox, and Alex sees the same screens. Turning it into a next action and completing that from Focus is the next slice, and it waits in [the queue](delivery-loop.md#queue-the-next-slices). Once that journey works, add [MCP capture](deploying-an-mcp-server-with-oauth.md#decide-what-a-tool-may-do) and prove that an open Inbox shows the new item without a reload.

## Rejoin at any checkpoint

If you fall behind, each checkpoint has a **rejoin card** so you can pick the workshop back up:

| Field    | What it holds                                                                     |
| -------- | --------------------------------------------------------------------------------- |
| Source   | The repository or a downloadable snapshot                                         |
| Revision | The exact tag or commit, such as `local-list`                                     |
| Launch   | The command and URL we just used. The scaffold's launch command is `pnpm run dev` |
| Data     | Whether the list starts empty, or how to load the starting tasks                  |

Check out the tag from the repository on the card, or use the verified commit recorded there. Run the launch command and confirm the starting data matches the card. If you are coming from the reference repository, use a revision whose evidence matches the checkpoint you need. Keep the early cards with your workshop notes. Once [the vault](where-state-lives.md#start-a-fresh-vault) exists, save them under `Rejoin Cards/` and link the latest verified one from `Narrowleaf.md`. [Save the checkpoint](cloudflare-wrangler.md#save-the-checkpoint) shows the card being filled in for `private-list`. To keep your own work, use a separate [worktree](worktrees.md), which we get to later in the workshop.

If hosting stalls, rejoin from the last verified local checkpoint, and keep the release open until the live smoke check passes. A local pass is worth saving, but it ships nothing. See [Deploy and check the result](cloudflare-wrangler.md#deploy-and-check-the-result).

Next, [Towards Systems Thinking](why-systems.md) explains why the course is about the system around the agent. Then we set up the repository, starting with [what belongs in its instruction files](user-and-project-instructions.md).
