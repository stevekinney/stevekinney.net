---
title: Practical Tips from Claude Code's Creator
description: 'What Boris Cherny tells new Claude Code users to do first, checked against the current version: ask, plan, let it see its work, share the setup.'
---

Most of this course is about the system around the agent. This page is about the first week with one, and I'm borrowing it from the person who built the thing.

[Mastering Claude Code in 30 minutes](https://www.youtube.com/watch?v=6eBSHbLKuN0) is Boris Cherny's talk for [Anthropic](https://www.anthropic.com/), a 28-minute video from May 2025: about 23 minutes of talk, then five of questions. (You may also run into it re-uploaded as [Practical Tips on How to Use Claude Code](https://www.youtube.com/watch?v=M8HuXu_bOco). It's the same talk.) Watch it. It's short, it's specific, and nearly all of it still holds.

Nearly, because the talk is old enough that a few of its shortcuts have moved (the list is [at the end](#what-changed-since-the-talk)). Everything below was checked against [Claude Code](https://code.claude.com/docs/en/overview)'s current documentation. The prompts and commands were tried on [Narrowleaf](narrowleaf-product-requirements.md), the task manager this course builds, so they name its files and columns. Swap in a feature and a design decision from your own code.

## Ask before you edit

His first tip is the one I'd keep if I could only keep one: in a codebase you don't know, don't start by asking for a change. Start by asking questions.

```text
How does a new task get from the inbox form to the database? Name the files
it passes through, in order.
```

In a dry run against Narrowleaf, that came back as six stops in order, from the route map to the table's migrations, and it said which two files it hadn't opened. That last part is why this works as a first move. You find out what the agent gets right without help, where it guesses, and what your [instruction file](user-and-project-instructions.md) needs to say, all before it has touched anything.

Questions about history work the same way. The agent reads the Git log, so you can ask why code looks the way it does and not only what it does. (In the talk it follows the commits to the issues they link, which needs a tool that can read your tracker.)

```text
Look through the Git history and tell me why completing a task is stored in
its own column. Name the commits.
```

In the same dry run, the answer named the commit that created the column and the one that first wrote to it, and then said the history gives no reason. That's the answer you want when there isn't one. A question with a wrong premise got the same treatment: asked why sign-in checks an invitation first, the agent said the premise doesn't hold, showed the searches of the code and the commit history that found no invitation anywhere, and pointed at the enrollment check the question probably meant. Both questions need a repository with some history behind it.

He also asks one every Monday, and it's worth stealing:

```text
What did I ship this week? Look at the Git log and group it by feature.
```

[The Stack and the First Route](narrowleaf-stack.md#read-the-five-files-that-matter) uses this move on the fresh scaffold, and [Research, plan, implement](planning-and-task-contracts.md#research-plan-implement) turns it into the first stage of a larger change.

## Say more by speaking

He doesn't hand-type a lot of his prompts. He turns on the operating system's dictation and talks. On a Mac that's [Dictation](https://support.apple.com/guide/mac-help/use-dictation-mh40584/mac), and on Windows it's [voice typing](https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f).

His reason is that specific prompts get better results, and talking makes a specific prompt cheap to produce. The constraints and the context you'd have skipped to save your wrists come out on their own. Explain the task the way you'd explain it to another engineer standing at your desk.

## Plan first, then let it check its own work

Two habits from the talk carry most of the weight.

The first is asking for a plan before any code, and you don't need a special mode for it. A sentence gets you the stop in any session, though only [plan mode](https://code.claude.com/docs/en/permission-modes) enforces it:

```text
I want tasks to have an optional due date. Don't write code yet. Give me a
plan and wait for my approval.
```

In a dry run with read-only tools, that came back with what exists today, four decisions it needed, a recommendation for each, and no edits. [Planning and Task Contracts](planning-and-task-contracts.md#how-much-planning-does-this-need) covers how much planning a change deserves.

The second is the one this whole course leans on: give the agent a way to see its own result, and let it go around two or three times. Tests work, and so does a screenshot of the running page. His example is a design mock. Paste the image into the session (he also drags one in, or gives its file path), ask for it to be built, give the agent a browser it can drive, and by his account the second or third pass is close to exact. That's the [minimum closed loop](why-systems.md#the-minimum-closed-loop) with a picture as the check, and [Visual Review](visual-review.md) builds the Narrowleaf version of it.

## Teach it your tools, then share the setup

An agent can use any command line tool you can name. Tell it the tool exists and to read `--help` first, and it works out the rest. If you find yourself using a tool a lot, write it into the instruction file so the next session already knows it.

The same trust covers Git. He asks for "commit, push, pull request" in one line, and the agent reads the log to match the repository's conventions before it writes the message. [The Delivery Loop](delivery-loop.md) is what that one line grows into once other people depend on the result.

Then make the setup something the whole team gets for free. His advice, when you're not sure where a piece of configuration belongs, is to start with the shared, checked-in version, because you write it once and everyone on the team benefits:

- **Instructions**: A short `CLAUDE.md` at the project root with the commands, the core files, and the decisions somebody would otherwise have to guess. Keep it short, because every line is read into every session. Rules for one subtree go in a `CLAUDE.md` inside it, which loads when the agent works there. Personal preferences go in `CLAUDE.local.md`. [User and Project Instructions](user-and-project-instructions.md) covers both.
- **Permissions**: When you keep getting asked about the same safe command, allow it in the checked-in `.claude/settings.json` so nobody on the team gets asked again. A deny rule there refuses a matching command, or a fetch of a matching domain, for everyone. It matches the tool call and not the intent, so a blocked fetch doesn't stop `curl` in a shell. When a block has to hold, pair it with a [sandbox](https://code.claude.com/docs/en/sandboxing). In the talk, the rules nobody can override live one level up, in a policy file an organization manages. [Claude Code's permissions documentation](https://code.claude.com/docs/en/permissions) has the rule syntax, and [The Enforcement Ladder](the-enforcement-ladder.md) covers when a rule beats a sentence.
- **MCP servers**: An MCP server hands the agent tools for another product, such as your issue tracker. `claude mcp add` with `--scope project` writes the server into a `.mcp.json` file at the project root. Commit it, and the server shows as pending for each teammate until they approve it in a session. [Planning and Task Contracts](planning-and-task-contracts.md#set-up-the-linear-project) has the command for [Linear](https://linear.app/).
- **Reusable prompts**: The talk calls these slash commands. They've since become [skills](skills.md), which also load on demand.

## Keys worth knowing

A terminal doesn't advertise its shortcuts. These are the ones worth knowing today, most of them from the talk. `claude --continue` was tried in a dry run. The rest are as [Claude Code's interactive mode documentation](https://code.claude.com/docs/en/interactive-mode) describes them.

| Key or command               | What it does                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| `Shift+Tab`                  | Cycles the permission mode. One press from the default accepts file edits without asking.      |
| `Esc`                        | Stops the agent mid-turn. The session stays intact for your next prompt.                       |
| `Esc` twice, on an empty box | Opens the rewind menu. [Managing a Long Session](managing-a-long-session.md) covers rewinding. |
| `!` before a command         | Runs the shell command yourself and puts its output in the conversation.                       |
| `@` before a path            | Mentions a file or folder so it's read into context.                                           |
| `Ctrl+O`                     | Shows the full transcript, including tool output the main view folds away.                     |
| `claude --continue`          | Picks up the most recent conversation in this directory.                                       |
| `claude --resume`            | Opens a picker of earlier conversations.                                                       |

`Esc` is the one people under-use. He's emphatic that it's safe whatever the agent is doing, so you don't have to wait for a wrong turn to finish. Stop it, say what you wanted, and carry on.

## The agent as a Unix utility

`claude -p` runs one prompt without the interactive screen and prints the answer, which makes it something you can pipe into and out of:

```sh
git log --oneline -15 | claude -p "Group these commits by feature, one line per group."
```

Add `--output-format json` when a script reads the result. The answer is in the `result` field. `--allowedTools` approves tools ahead of time so the run doesn't stop to ask. It isn't a fence: a tool you leave off still runs if it needs no approval. [Claude Code's documentation for running it programmatically](https://code.claude.com/docs/en/headless) lists the rest.

> [!WARNING] A `-p` run loads the project's configuration without asking
> Run this way, Claude Code loads the [hooks](hooks.md) (commands the harness runs on its own events) and MCP servers a repository configures, with no trust prompt first, as [the same documentation](https://code.claude.com/docs/en/headless#start-faster-with-bare-mode) warns. In a repository you didn't write, add `--bare`, which skips them. Bare mode doesn't use your subscription sign-in. Without an API key in `ANTHROPIC_API_KEY`, it answers "Not logged in."

[Goals and Loops](goals-and-loops.md) and [Routines and Schedules](routines-and-schedules.md) build on this mode.

## More than one at a time

The talk ends where the second half of this course begins. He says he usually runs one session at a time, with a few terminal tabs across different repositories. The heaviest users he sees keep several checkouts of one repository, or several Git worktrees, with a session in each. [Worktrees](worktrees.md) is how Narrowleaf does it, including the parts that bite.

## What changed since the talk

- **Installing**: The talk installs with npm. The [recommended installer](https://code.claude.com/docs/en/setup) is now a script, and npm still works.
- **Seeing full output**: The talk says `Ctrl+R`. That key now searches your prompt history, and `Ctrl+O` shows the transcript.
- **Remembering something**: The talk types `#` to save a note into `CLAUDE.md`. The current documentation doesn't list that shortcut. Ask the agent to add the line to `CLAUDE.md`, or open the file with `/memory`.
- **`Esc` twice**: It used to jump back through history. Now it clears a draft if you've typed one, and opens the rewind menu if you haven't.
- **Slash commands**: Files in `.claude/commands/` still work, and new ones are written as skills.
- **The SDK**: What the talk calls the Claude Code SDK is the `-p` mode above, plus the [Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) for programs.

None of that changes the advice. Whatever you learn in the first week belongs in a file the next session reads, not in your head.
