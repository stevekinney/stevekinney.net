---
title: Planning and Task Contracts
description: 'Match planning to the task, question a brief in rounds, and groom Linear tickets with a skill, a reviewer, and an anchor commit until they are Ready.'
---

Agents are _terrible_ at noticing that a task is underspecified. They'll happily pick an interpretation and sprint. The cheapest time to resolve ambiguity is before anyone, human or model, has written a line of code.

That doesn't mean every task needs a spec. Most don't. The skill is knowing how much planning a given task deserves.

## How much planning does this need?

Work down this list and stop at the first match. The expensive cases are at the top, so they get caught first. (Spec, plan, and task contract are defined right after the table.)

| The task looks like…                                                         | Do this                                                                                                                                               |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requirements are known and getting it wrong is expensive                     | Spec, then tests derived from the spec, then code. The implementing session can't edit either. If the code is unfamiliar, add a research phase first. |
| You have no idea how to build it                                             | Prototype first. No spec.                                                                                                                             |
| You're not sure what you want yet                                            | Have the agent question you in rounds, then write a spec                                                                                              |
| Cross-cutting change in code you _don't_ know                                | Research, then plan, then implement, each phase in a fresh context                                                                                    |
| Small or medium change in code you understand, more than a one-sentence diff | Plan. Iterate on the plan, then implement.                                                                                                            |
| You could describe the diff in one sentence                                  | Nothing. Just ask.                                                                                                                                    |

In that first row, "either" means the spec and the tests. [Protecting the oracle](verification-and-evidence.md#protecting-the-oracle) covers how to make that stick.

A _context_ is everything the model can see when it decides its next step: your messages, its instructions, and every file or command output so far. A _fresh_ context starts with none of that history.

Three terms need pinning down, because people use them interchangeably:

- A **task contract** is the minimum: the outcome you want, how far the agent may go, and what would prove it worked. ([Towards Systems Thinking](why-systems.md) has an example.)
- A **plan** is a task contract plus the exact files, the order of the changes, and a check for each step.
- A **spec** is a bigger, more self-contained plan for work that's ambiguous or expensive to get wrong. It adds the interfaces involved and an explicit out-of-scope list.

Each contains the one before it, and you write the smallest one the task deserves. If the spec is longer than the diff it describes, you used the wrong tool.

![Three nested boxes show how much a task needs written down. The outer box is a spec, which adds the interfaces involved and an explicit out-of-scope list. Inside it, a plan adds the exact files, the order of the changes, and a check for each step. At the center sits the task contract: the outcome you want, how far the agent may go, and what would prove it worked. The three items are numbered.](assets/planning-and-task-contracts-contract-plan-spec.svg)

## Research, plan, implement

For anything cross-cutting, split the work into three phases. Each one ends in an artifact you actually read. The first two are files: `research.md` and `plan.md`. [HumanLayer's write-up](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/ace-fca.md) makes the case for this: a small misunderstanding in research turns into a large error in the code.

- **Research**: Read-only. What exists, where it lives, how it connects, which tests already cover it, and what assumptions the agent made along the way. No opinions. No proposals.
- **Plan**: Phases, each naming the exact files it touches and the command that proves it worked.
- **Implement**: One phase at a time. If its checks fail, implement that phase again, and fold the verified status back into `plan.md` only once they pass.

The payoff is where your review goes: you read the short research and plan instead of the long diff, and the plan doubles as the resume point when a session runs out of room.

Start each phase with a fresh context and the previous phase's artifact. The artifact is the handoff, not the conversation. [Managing a Long Session](managing-a-long-session.md) covers what to do when one session gets long.

![Three phase cards run left to right: research, plan, implement. Each sits under a label saying fresh context. Between research and plan stands a card for research.md, and between plan and implement a card for plan.md, both marked as the files you read. A dashed arrow loops from implement back to plan.md once checks pass. The point is that you review two short files instead of the long diff.](assets/planning-and-task-contracts-research-plan-implement.svg)

Be suspicious of the research phase in particular, because a fluent summary of a codebase is not evidence. Ask for the claims as a numbered list with a file and line number for each, open the citations, and delete the ones that don't hold up. ([Verification and Evidence](verification-and-evidence.md) applies the same instinct to finished work.)

## Let the agent interview you

In the research phase, the agent writes and I read. Just as often, I work the other way: I write out my plan first, then use the model as a [rubber duck](https://en.wikipedia.org/wiki/Rubber_duck_debugging) and ask what I haven't considered, which assumptions aren't true, and where a cold reader would get lost. Try [speaking the plan](practical-tips-from-claude-codes-creator.md#say-more-by-speaking) with your operating system's dictation instead of typing it. A spoken plan runs longer, and the extra detail gives the duck more to find holes in.

The [junior engineer](exemplar-subagents.md#junior-engineer) in [Exemplar Subagents](exemplar-subagents.md) makes this repeatable by reading a plan cold.

When you haven't written anything yet, have the agent ask _you_ questions, through the `AskUserQuestion` tool, which presents each question as options you pick from. (Codex calls it `request_user_input`, available only in Plan mode.)

> [!WARNING] Don't answer "you decide" to every question
> It launders the agent's guesses into a document that looks like your decisions. If you have no opinion on a particular question, say so and move on.

Left alone, the agent asks about things it could have read, or about a question that depends on one you haven't settled. The next section fixes both.

## Question the brief in rounds

The idea comes from Matt Pocock's [grill-me skill](https://github.com/mattpocock/skills): the agent grills you until every branch of the design is resolved. Ours has four rules.

- **Look facts up instead of asking**: If the repository, the prototype, or the documentation answers it, read it and say what you found.
- **Ask in rounds**: Each round asks every question that can be answered now, and holds back any question that depends on one still open.
- **Recommend an answer**: Every question carries a recommended answer and the reason. You can agree ten times quickly and spend your attention on the two that deserve it.
- **Know when to stop**: Stop when no remaining question could change what gets built and you've confirmed the list of decisions.

```text
The brief: Alex captures "Organize a meetup" in the Inbox, reloads, and completes it.

Question this brief in rounds. Read the prototype and the repository first and
answer whatever they settle. Ask every remaining question that can be answered
now, each with your recommended answer and why. Hold back any that depends on an
open one. Stop when no remaining question could change what gets built, then
list the decisions for me to confirm.
```

The confirmed list feeds the tickets below. For bigger work, ask for it as one self-contained `SPEC.md` with the files and interfaces involved, an out-of-scope list, and an end-to-end verification step, then implement in a fresh session.

## Decide when an issue is Ready

An issue is Ready when it names one outcome and tells the agent where to stop. Our **Definition of Ready** has five parts: a real caller, a starting state, an observable result, a check that distinguishes success from a plausible bug, and a clear place to stop.

The test is a fresh reviewer. An issue is Ready when a reviewer who hasn't seen the conversation has no open question whose answer would change what gets built. If they still have to guess whether a completed task stays on the list, keep the issue in intake and answer the question.

Product decisions stay with the owner. A [Jev](jev.md#triage-a-linear-intake-queue) check can suggest where to route an item, never decide.

## Set up the Linear project

Create a [team](https://linear.app/docs/teams) and a project in [Linear](https://linear.app/), then connect your agent to it. Linear runs an [MCP server](https://linear.app/docs/mcp), a service that hands an agent tools for another product: here, reading and writing issues. In Claude Code, run `claude mcp add --transport http linear-server https://mcp.linear.app/mcp`, then type `/mcp` in a session to sign in. That adds the server for you alone. Add `--scope project` and Claude Code writes it to a `.mcp.json` file at the project root instead. The file holds the address and no credentials. Commit it, and the server arrives with the repository, pending until each person approves it and signs in. In Codex, `codex mcp add linear --url https://mcp.linear.app/mcp` adds the server and asks you to sign in. Then set up what an agent can query later.

- **Intake**: A queue for unsorted requests. Linear's [Triage](https://linear.app/docs/triage) is a special inbox where issues from integrations and from people outside the team land, and you accept, decline, mark as duplicate, or snooze them. If it isn't available to you, use a dedicated intake status.
- **Ready**: A status for an issue that meets the Definition of Ready above. If your team's workflow doesn't have one, add it in Settings, under Teams, then Issue statuses.
- **Labels**: A small set for the kind of work. [Labels](https://linear.app/docs/issue-properties-home) can live on a team or the whole workspace.
- **Dependencies**: Use native [blocked by and blocking relations](https://linear.app/docs/issue-properties-home), not a sentence an agent can misread.
- **Updates**: Comment on an issue when its status changes. A [project update](https://linear.app/docs/initiative-and-project-updates) reports progress with a health of On track, At risk, or Off track.

The project starts with four issues, in this order:

| Issue                             | Blocked by                      | Closes with                                                                             |
| --------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| Open the local Inbox              | Nothing                         | The design rows walked by keyboard and an owner test                                    |
| A captured task survives reload   | Open the local Inbox            | A focused check on local persistence and an independent review                          |
| Deploy a private task list        | A captured task survives reload | Real sign-in, owner isolation on the candidate, and a live smoke check on that revision |
| Add Inbox state to existing tasks | Deploy a private task list      | An upgrade fixture that preserves existing task IDs and completion                      |

Each of the first three gets its full text in the step that builds it. The fourth stays a title, a blocker, and its closing evidence until [the first upgrade](delivery-loop.md#ship-the-first-upgrade-twice) gives it a check.

Have the agent show its changes before applying them, then read every issue and relation back. The trap is an arrow pointing the wrong way: a tidy board that says to start with the deployment. Check that exactly one issue has no unresolved blocker.

Now the project instructions can say where work is tracked. Add this to `CLAUDE.md` and commit it:

```markdown
## Where things are tracked

- Work from a Linear issue takes its scope and criteria from the issue. Do not widen it.
```

## Write the first ticket

Here is the first ticket, exactly as we'll file it. It's the local Inbox, and it ends at the `local-list` tag. Each field answers a question a cold reader would otherwise guess.

```text
Title: Open the local Inbox
Caller: Alex, the seeded development user, in a fresh browser profile.
Starting state: The Inbox is empty.
User action: Open the app and add "Organize a meetup." Tab to its completion
  control and complete it from the keyboard. Then, at 390 px, add the long
  community-center title: "Check whether the community center can host the
  meetup on a Thursday evening."
Expected observation: Alex's Inbox opens with no sign-in screen, and the four
  design rows hold.
  Row 1: On an empty Inbox, the capture field is the first control reached and
    the empty message is visible.
  Row 2: Pressing Return with a non-blank title adds one row, clears the field,
    and leaves focus in the field.
  Row 3: At 390 px, the long community-center title wraps, the completion
    control stays aligned with the start of the title, and the page does not
    scroll horizontally.
  Row 4: A keyboard user can reach the completion control, activate it, and see
    a visible focus ring before and after.
Check: Start the app with the development identity set and walk the user action
  above at 390 px and at desktop width. Record the exact dev command and URL
  with the result. The implementation adds a test that a request claiming
  another owner is still Alex and gets no owner once the setting is removed.
Failure witness: A completion control that works with a click and is skipped by
  Tab. The desktop screenshot looks right and the keyboard walk fails.
Delivery boundary: Local behavior demonstrated on the candidate and tagged
  `local-list`. Tasks live in the page, so a reload empties the list. Storage,
  hosted accounts, and deployment are separate work.
```

- **Caller and starting state**: Who does this, and from what. The Inbox must be _empty_.
- **Action, observation and check**: What Alex does, what you can see afterward, and the steps that produce it. The observations are the [design rows](design-language-and-prototype.md#carry-the-states-into-tickets), pasted in.
- **Failure witness**: A plausible wrong implementation, and what the check shows against it. People skip this field, and it's the one that makes the check worth running. If you can't name a wrong implementation your check would catch, you haven't written a check yet. The next ticket's witness, a list that lives in memory, gets run for real in [A Persistence Check That Can Fail](persistence-check.md).
- **Delivery boundary**: Where the work stops. Storage isn't in this ticket, and neither is sign-in.

![A ticket drawn as a card with eight rows, using the first Narrowleaf ticket as the example: title, caller, starting state, user action, expected observation, check, failure witness and delivery boundary. Brackets on the right group the rows. Caller and starting state say who and from what. Action, observation and check say what Alex does and what you see. Failure witness, in red, is the field people skip. Delivery boundary says where the work stops.](assets/planning-and-task-contracts-ready-ticket.svg)

The second ticket, "A captured task survives reload," is written out in [A Persistence Check That Can Fail](persistence-check.md#start-from-zero), and the third, "Deploy a private task list," in [Sign-in, Sessions, and Authorization](sign-in-and-authorization.md#write-the-third-ticket). Every ticket gets a narrow scope, observable acceptance criteria, a verification command, and a delivery boundary.

## Build a grooming skill and a reviewer

You can groom four tickets by hand. The queue won't stay at four, and by the tenth ticket, hand-grooming slips. Two gates stand between a draft and Ready, and they check different things.

- **A script for structure**: A mechanical fact gets a script with an exit code. Is every field of the form present and non-empty? The script exits non-zero and says what's missing.
- **A reviewer for meaning**: Would a wrong implementation pass this check? That takes judgment, so it goes to a read-only reviewer that hasn't seen the conversation.

First the skill. A [skill](skills.md#what-a-skill-is) is a folder with a `SKILL.md`, and a project skill lives in `.claude/skills/`. Create `.claude/skills/groom-workshop-issue/SKILL.md`:

```markdown
---
name: groom-workshop-issue
description: Prepare a workshop issue for implementation and report acceptance gaps.
---

Run `node .claude/skills/groom-workshop-issue/scripts/check-structure.ts` on the
draft first. If it exits non-zero, return its message and stop. Then read the
draft and relevant source. Return the caller, starting state, user action,
expected observation, check, failure witness, and delivery boundary. Identify
the smallest plausible faulty implementation. Explain whether the proposed
check would fail against it. Return Ready only when the contract and required
verification are usable. Return a draft and one decision question otherwise.
Report the revision you inspected. Leave tracker updates with the coordinating
session.
```

The skill's first line runs a script that doesn't exist yet. Ask the agent for it:

```text
Add a structure check to the groom-workshop-issue skill:
.claude/skills/groom-workshop-issue/scripts/check-structure.ts, with no new
dependency. It reads a draft ticket from the file path it is given, or from
standard input when there is none. A draft has seven fields, each on a line
that starts with its label and a colon: Caller, Starting state, User action,
Expected observation, Check, Failure witness, Delivery boundary. Exit 0 when
all seven are present and non-empty. Otherwise print each missing or empty
field and exit 1. Run it on a draft with one field removed and show me the
exit code.
```

Those are the ticket's own seven labels, so the script and the tickets can't drift apart. [Node.js](https://nodejs.org/) 24 runs a TypeScript file like this one directly, with nothing to build.

The reviewer is a [subagent definition](subagent-configuration.md#where-definitions-live) in `.claude/agents/`. Give it a `tools` allowlist of read-only tools. An allowlist is firmer than asking nicely, and [a `plan` permission mode isn't read-only under `auto`](subagent-configuration.md#fields).

```markdown
---
name: ready-reviewer
description: Reads a draft ticket cold and reports every choice that would change what gets built. Never edits.
tools: Read, Grep, Glob
---

You have not seen the conversation behind this draft. For each place you would
have to guess, name the wrong implementation that could pass the proposed
verification. Return only the choices that would change what gets built, ranked
by risk, each with your recommended answer. End with the line "Open questions:
N".
```

Run a weak draft through both gates first. This one seeds the task before the browser opens, so it passes even when saving does nothing.

```text
Caller: Alex.
Starting state: The store already holds "Organize a meetup."
User action: Open the app.
Expected observation: The row is there.
Check: Open the page and look for the row.
Failure witness: None.
Delivery boundary: Saving works.
```

Type `/groom-workshop-issue` and paste the draft after it. Then ask for the second gate by name: "Use the ready-reviewer subagent to review this draft," with the draft pasted again. The script passes it, because every field has something in it, even a witness that says "None." Meaning is the reviewer's job, and the reviewer should object that nothing here exercises a save.

Then try the borderline case, where the structure is fine and the hole is harder to see.

```text
Caller: Alex, using a fresh browser profile.
Starting state: An empty disposable store.
User action: Add "Organize a meetup." Reload. Open the first row.
Expected observation: The row opens and the title matches the submitted title.
Check: Follow the browser steps above.
Failure witness: The in-memory variant loses the row on reload.
Delivery boundary: Local behavior demonstrated on the candidate.
```

It starts empty and survives a reload, so it feels right. Trace a faulty implementation:

```text
Submit -> server creates row 1 and row 2 with identical titles.
Reload -> the list shows both rows.
Open the first row -> its title still matches.
```

A reviewer will find several holes in this draft. The one to make sure it finds is the count: _The proposed steps check one selected row and never assert how many there are. A double insert can pass. Require exactly one new matching row after submission and exactly one after reload, with none in the starting state._ If it doesn't raise the count on its own, ask it to trace the two-row example.

Don't wait for the count of open questions to reach zero. A reviewer asked to find guesses always finds some, and ours came back with ten on the first ticket above. Sort what it returns into three piles.

- **Already answered**: The ticket or the prototype settles it. Where do tasks live? The delivery boundary says they live in the page.
- **The builder's call**: Every reasonable answer builds the same thing, or the check would catch a bad one. Which key completes a task is one of these.
- **Changes what gets built**: Nobody has decided, and two builders would ship different things. What does a request with no owner get? Answer that one on the ticket: the Inbox refuses the request.

The issue is Ready when the third pile is empty. If you move it with a question still open, write down which one and why on the ticket, so the next reader knows it was a decision and not an oversight.

Afterward, compare yours with [Peanut Gallery](https://github.com/stevekinney/peanut-gallery)'s `planning` skill and `junior-engineer` reviewer, the grown-up reference, not the first install. (Use version 0.14.0 or later; `claude plugin list` shows yours.)

## Record the anchor commit

When you groom a ticket, write down what you checked it against: the **anchor commit**, the commit its research was done against, and the date. It goes on one line, the last line of the description, always in this form:

```text
Anchor: <full commit hash> <YYYY-MM-DD> -- <path> <path>
```

The paths are the ones the ticket leans on, because the recheck at the claim compares only those. The `--` is the separator `git diff` puts before paths, so everything after it pastes straight into that recheck. Let the shell fill in the hash and the date, so nobody copies a hash by hand:

```sh
printf 'Anchor: %s %s -- app/routes.ts app/components\n' "$(git rev-parse HEAD)" "$(date +%F)"
```

Do that for the first ticket now: commit the grooming skill and the reviewer and push, run the ticket through both gates, answer whatever lands in the third pile, print the anchor line and add it, and move the ticket to Ready. Its paths are `app/routes.ts` and `app/components`, which is why they're already in the command. At the claim, compare the anchor with the current base, limited to the paths the ticket cites, and sort each part of the plan as unaffected, still true, or needs revisiting. [Handing a Ready Issue to a Fresh Session](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim) covers that other half.

Here's the demonstration, on the second ticket. After you groom it, one of two changes lands:

| Change                                                                                                  | What it does to the ticket                                                                                                    |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A: The save function and its test are unchanged. A comment explains which path saves it.                | Still Ready. At most, the ticket's pointer to that code needs an update.                                                      |
| B: The save action now calls a different storage implementation, and the test still mocks the old call. | The verification premise reopens: the check no longer exercises the real save. Alex's expectation hasn't changed, so keep it. |

Ask a reviewer to cite each change since the anchor and say whether the work is still Ready, the verification needs refreshing, or the owner needs to decide again. Change B is the dangerous one: the ticket still reads fine and the test still passes, and neither tells you the check stopped checking.

## Turn the Linear habits into a skill

The grooming skill gets an issue to Ready. After that, the issue gets claimed, built, reviewed, and closed, often by four different sessions, and every one of them writes to Linear. Left to guess, each session invents its own habits. The worst guess is the one that feels tidiest: ticking off criteria inside the description as the work goes. The next session reads a contract that says the work is half done, and nothing says who changed it or why.

So write the habits down once, as rules an agent can follow without a judgment call. There are four.

- **Description and comments**: The description is the contract, and it has one current version. Comments are the running log: claims, progress, evidence, blockers, and handoffs. A change of plan is the only thing that edits the description, and it leaves a comment saying what changed and why.
- **Anchor**: Every time an issue or the project is groomed, it gets a fresh anchor line. A recheck that finds nothing to change isn't a groom, so it leaves the anchor alone and records what it checked in a comment.
- **Statuses**: Each move has one trigger, and only the coordinating session makes it. A blocked issue keeps its status and says why in a comment, because a status says where the work is and a blocker says why it stopped.
- **Project updates**: One at the end of any session that moved a status or changed the project's health. The health follows from the work that started and then got stuck, so two sessions looking at the same board report the same thing. An issue waiting its turn in the queue doesn't count.

Under all four, every write gets read back. A write the agent didn't read back is a write it hopes happened.

Linear's MCP server shows up with different tool names in different clients, so the skill names outcomes—"post a comment," "move the issue to Done"—and never a tool.

```text
Write a project skill named linear-habits, in
.claude/skills/linear-habits/SKILL.md beside the grooming skill, with the same
frontmatter: a name, and a description that says to use it before any write
to Linear. State each rule as an outcome ("post a comment", "move the issue to
Done"), never as a tool name, because each client names the Linear MCP
server's tools differently. Put these rules in it:

- Writers: only the coordinating session writes to Linear. Workers and
  reviewers propose. Read every write back and compare it with what you meant
  to write. If they differ, fix it and read it back again.
- The description is the contract: the seven grooming fields, with the anchor
  line last. Claims, progress, evidence, blockers and handoffs are comments,
  and none of them edits the description.
- A change of plan edits the description, replaces the anchor line, and then
  posts a comment with what changed, why, and the old and new anchor. If any
  of the seven fields changed, the issue goes back to Backlog until both
  grooming gates pass again. A recheck that changes nothing leaves the
  description and its anchor alone, and posts a comment naming the commit it
  checked.
- The anchor line has exactly this form:
  Anchor: <full commit hash> <YYYY-MM-DD> -- <path> <path>
  The commit is a pushed commit whose code you read, the date is the day you
  read it, and the paths are the ones the issue leans on. A groomed project
  carries the same line in its description, with every path its issues cite.
- Statuses: Backlog to Ready once both gates pass and I approve. Ready to In
  Progress at the claim, with the issue assigned and a comment naming the
  worker and the anchor. In Progress to Done after the evidence comment. Back
  to Backlog when a recheck or a plan change reopens it. A blocked issue keeps
  its status and gets a comment naming the blocker and the next step, plus a
  blocked-by relation when the blocker is another issue. Every move gets a
  comment saying why.
- Post a project update at the end of every session that moved a status or
  changed the project's health. Health counts only issues that were started
  and then got stuck. An issue waiting its turn behind another issue is not
  blocked. Health is On track when no started issue is stuck, At risk when
  every stuck issue has a next step, and Off track when one doesn't. The body
  names the commit main is at, then Done, Next and Blocked, each a list of
  issue keys or "None". Blocked lists only the stuck issues.

Write only that file and do not contact Linear. Show me the file, then list
every status name you assumed that a Linear team might not have.
```

Claude Code asks before it writes anything under `.claude/`, so approve that write when it asks. Then check what it wrote against the four habits, and pay attention to the last part of its answer. Linear teams don't all use the same statuses. Ready is the one you may have added by hand when you [set up the project](#set-up-the-linear-project). If your team's names differ, change the names in the skill and keep the rules.

Leave this one model-invocable. It doesn't do anything on its own: it's the rules an agent reads right before it writes, so it has to load when the agent is about to write, not when you remember to type it. The delivery loop you'll write later is the opposite case: it pushes and merges, so it's [marked invoke-only](skill-configuration.md#configuring-invocation).

A skill only helps once it's loaded. Without it, the habit an agent most often gets wrong is the description, so put that rule where every session reads it. Add a second line to `CLAUDE.md`, under the one you added when you set up the project:

```markdown
## Where things are tracked

- Work from a Linear issue takes its scope and criteria from the issue. Do not widen it.
- An issue's description is its contract: report progress, evidence and handoffs in comments, never by editing it. Follow the `linear-habits` skill for every Linear write.
```

Commit the skill and the line together. Then use the skill once for real. The project needs its own anchor, and it hasn't had an update yet.

```text
Use the linear-habits skill. Add the anchor line to the Narrowleaf project's
description, with every path its groomed issues cite, and post the project's
first update. Show me both before you write them. Then write them, read them
back, and show me what Linear returned.
```

The update should say On track, because one issue is Ready and nothing that started is stuck. If it says At risk because the other three issues are waiting behind the first, the health rule in your skill still leaves room to guess, so fix the skill before you go on. When you [turn the delivery loop into a skill](delivery-loop.md#turn-the-loop-into-a-skill), its claim and closeout are the status moves you just wrote down.

The first ticket is Ready and anchored. Before anyone builds it, [set up the review](independent-code-review.md) its candidate will face. Then [hand it to a fresh session](handing-off-a-ready-issue.md).
