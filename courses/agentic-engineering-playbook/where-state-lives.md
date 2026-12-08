---
title: Where State Lives
description: 'Every kind of state needs one home. Record decisions with a date, commit, evidence, and reopening condition, and supersede old notes instead of rewriting them.'
---

Once agents work across sessions, they need somewhere to put what they know. If you don't choose that place on purpose, it chooses itself: a stray `NOTES.md` here, a half-finished checklist in a chat there. A week later nobody can say which one is true.

[Sentinels](sentinels.md) handle the narrow case of one process telling another a single fact. The wider question is where each _kind_ of state belongs.

## One kind of state, one home

| State                                  | Home                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Source and shared project instructions | The repository (`CLAUDE.md`; see [User and Project Instructions](user-and-project-instructions.md))                   |
| Personal instructions                  | `CLAUDE.local.md`, which stays out of Git                                                                             |
| Decision records                       | A second brain, like [Obsidian](https://obsidian.md), in a vault of its own                                           |
| Work status                            | An issue tracker, like [Linear](https://linear.app)                                                                   |
| Research and concepts                  | The same second brain                                                                                                 |
| Ephemeral execution                    | The session, or the harness's own task list for it                                                                    |
| Evidence                               | CI, logs, and reports                                                                                                 |
| Loop plans and scratch                 | Files in the working tree that you don't commit, regenerated freely                                                   |
| Sentinels and handoffs                 | Gates: a state directory the agent can't write to. Handoffs: anywhere the agent writes. See [Sentinels](sentinels.md) |

A **second brain** is a personal knowledge base: a folder of linked notes you keep across projects. The tool matters less than the rule: each kind of state goes in the venue built for it, because each venue is bad at the others' jobs. Work status in a notes folder drifts. Long research in an issue tracker becomes a wall of text nobody reads.

![A map from five of the nine kinds of state to their homes, one arrow per row. Source and shared project instructions live in the repository, in CLAUDE.md. Personal instructions live in CLAUDE.local.md, drawn as a dashed card because it stays out of Git. Decision records live in a second brain such as Obsidian, in a vault of its own. Work status lives in an issue tracker such as Linear. Evidence lives in CI, logs, and reports.](assets/where-state-lives-venues.svg)

Loop plans are throwaway: the `IMPLEMENTATION_PLAN.md` in [The Ralph Loop](the-ralph-loop.md) gets regenerated whenever it goes stale. Gate markers aren't, because they are evidence; [When a scheme has already failed](sentinels.md#when-a-scheme-has-already-failed) explains.

A progress file, or the note the [session handoff skill](exemplar-skills.md#session-handoff) writes, is a handoff. It orients the next session and nothing more, so it goes wherever the agent can write it and the next agent will read it first.

## Stale information costs more than tokens

An agent that has to re-derive a fact, over and over, is slow and spends tokens. An agent that trusts an out-of-date note is _confidently wrong_, and nothing in the transcript tells you why.

Treat old notes as leads, not facts.

## Give every note a `verified_at`

The fix is cheap. Give every durable note (a decision record, a piece of research) a `verified_at` date separate from `updated`, which only records the last edit. Editing a note isn't the same as verifying it.

```yaml
updated: 2026-11-20
verified_at: 2026-09-02
```

That note was touched in November, but nobody has checked its claim since September. A matching hash, a fingerprint of the file's contents and the same idea as the hashes that key the markers in [Sentinels](sentinels.md), doesn't help either: it means the bytes haven't changed, not that the claim is still true. When an agent reads a note with an old `verified_at`, it should re-check the claim before relying on it.

And a missing date beats an invented one. If nobody knows when something was last checked, leave the field empty so the reader knows to check.

## Supersede, don't rewrite

When a durable note changes, don't overwrite the old one. Mark it `status: superseded` and link it to its replacement.

"What's true now?" and "What did we believe when we made that decision?" are different questions. Overwriting loses the second one. Decisions need that history most, because the reason you decided something is often the first thing you'll want when it stops working.

## Start a fresh vault

A **vault** is a folder on your computer where Obsidian keeps your notes as Markdown files.

We'll start a new vault for Narrowleaf instead of reusing the one you already have. An agent searching your existing vault will find notes about everything else you do. In Obsidian, use _Create new vault_, give it a name, and pick a location with _Browse_ ([Obsidian's own instructions](https://obsidian.md/help/Getting+started/Create+a+vault)). Keep it outside the repository.

Create three folders and a project note in the vault.

| Path              | What it holds                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Narrowleaf.md`   | What the app does, where [the repository](narrowleaf-stack.md#scaffold-the-app) lives, which [Linear project](planning-and-task-contracts.md#set-up-the-linear-project) tracks the work, and a link to the latest verified rejoin card. |
| `Decisions/`      | Architectural decision records (ADRs), with evidence and a condition for reopening each decision.                                                                                                                                       |
| `Rejoin Cards/`   | One [rejoin card](narrowleaf-steel-thread.md#rejoin-at-any-checkpoint) per verified checkpoint, named for its tag.                                                                                                                      |
| `Retrospectives/` | One [retrospective record](retrospectives.md#have-a-fresh-session-recover-it) per change you try, with the failure, prevention, replay evidence, baseline, and review date.                                                             |

Write the card for the most recent checkpoint you've verified. Use the launch command, URL, and starting data you checked for that revision, then link the card from `Narrowleaf.md`.

Then tell the agent the vault exists. Add a line under "Where things are tracked" in `CLAUDE.md` and commit it. Replace the example path with the path you chose. Use `~` when the vault lives under your home directory.

```markdown
- The Narrowleaf vault is at `~/Documents/Narrowleaf Vault`. Start with `Narrowleaf.md` for the latest verified rejoin card. Before revisiting an architectural decision, read its record in `Decisions/` and check it against the current code.
```

## Write a decision record

Each decision gets a date, the commit it was true at, the evidence that changed your mind, and a condition for reopening it. Without the reopening condition, a record is an old opinion.

```markdown
## <The decision, as a sentence>

- Date: <the day you decided>
- Commit: <the output of git rev-parse HEAD>
- Current choice: <what we do now>
- What changed my mind: <the observation that did it>
- Evidence: <a link to the capture, fixture, or pull request that shows it>
- Where it applies: <the files, screens, or states it covers>
- Reopen when: <the change or observation that makes this wrong>
```

Start with [where the task store lives](narrowleaf-stack.md#where-the-task-store-lives). Copy that decision from `docs/architecture-decisions.md` into `Decisions/`, keeping the original decision commit and evidence. Check it against today's code and add the revision and date you verified it at. Keep the repository note as the snapshot from the interview. From here on, follow the current record and its successors in the vault.

Not every correction belongs in a note. A stable rule a script can check, such as a control that must stay visible at 390 pixels wide, becomes a check. A taste call on one screen needs only the record and a before-and-after. A requirement the agent could have seen before starting belongs in the next ticket.

## Let a fresh session recover a decision

Open a fresh session in the repository after you've written the task-store record and linked the latest rejoin card. Let the session find the vault from `CLAUDE.md`. If it asks to read that folder, grant read access and paste this:

```text
We are about to change how Narrowleaf saves tasks. What did we decide about
where the task store lives? Find the current decision and the evidence it cites.
Tell me which commit it was true at, and what change or observation should
reopen it. Then find the latest verified rejoin card. Give me its tag or commit,
the launch command, the URL, and the starting data. If the notes don't
establish one of those things, say what you couldn't find. Do not edit anything.
```

A good answer names the decision, the evidence, the commit, and the reopening condition, and if the commit has moved on, it says the old evidence describes an older revision. If it answers from memory or invents a measurement, your record is missing something.

The checkpoint in the answer should match the card linked from `Narrowleaf.md`. If the session guesses from a branch or an unverified tag, check the link and try again in a fresh session.

Two plugins from the [plugin marketplace](https://github.com/stevekinney/agent-plugins) make this easier. Brain Jar installs for your user. Historian installs into a project, so run its line from inside the Narrowleaf repository.

- [Brain Jar](https://github.com/stevekinney/brain-jar) adds an `obsidian-vault` skill that reads and writes notes in a vault you already have. It does not create one, which is why you made the vault first. Ask it to find what the vault says about a decision and show the evidence.
- [Historian](https://github.com/stevekinney/historian) keeps a searchable local history of your sessions and the decisions made in them, tied to the worktree and session that produced them. A fresh session can search it. It has no field for a reopening condition, so that stays in your note.

```sh
claude plugin marketplace add 'stevekinney/agent-plugins#main'
claude plugin install brain-jar@stevekinney --scope user
```

Then, from inside the Narrowleaf repository:

```sh
claude plugin install historian@stevekinney --scope project
```

In Codex, register the marketplace with `codex plugin marketplace add stevekinney/agent-plugins --ref main`, then run `codex plugin add brain-jar@stevekinney` and `codex plugin add historian@stevekinney`. Open a fresh session afterward.

The vault holds what you decided. Next, [Visual Review with Galleries and Recordings](visual-review.md) puts what you built in front of a reviewer.
