---
title: Practical Tips from Claude Code's Creator
description: 'What Boris Cherny tells new Claude Code users to do first, checked against the current version: ask, plan, let it see its work, share the setup.'
---

Most of this course is about the system around the agent. This page is about the first week with one, and I'm borrowing it from the person who built the thing.

[Boris Cherny's practical tips for Claude Code](https://www.youtube.com/watch?v=M8HuXu_bOco) is a 28-minute talk from May 2025, with five minutes of questions at the end. (Anthropic's own upload of it is called [Mastering Claude Code in 30 minutes](https://www.youtube.com/watch?v=6eBSHbLKuN0).) Watch it. It's short, it's specific, and nearly all of it still holds.

_Nearly_ is doing some work there. The talk is old enough that a few of its shortcuts have moved, so everything below was checked against Claude Code's current documentation, and the prompts were tried on a Narrowleaf build. [What changed since the talk](#what-changed-since-the-talk) lists the differences.

## Ask before you edit

His first tip is the one I'd keep if I could only keep one: in a codebase you don't know, don't start by asking for a change. Start by asking questions.

```text
How does a new task get from the inbox form to the database? Name the files
it passes through, in order.
```

In a dry run against Narrowleaf, that came back as six files in order, from the route map to the migration, and it said which two of them it hadn't opened. That last part is why this works as a first move. You find out what the agent gets right without help, where it guesses, and what your [instruction file](user-and-project-instructions.md) needs to say, all before it has touched anything.

Questions about history work the same way. The agent reads the Git log and the issues the commits link to, so you can ask why code looks the way it does and not only what it does.

```text
Look through the Git history and tell me why completing a task is stored in
its own column. Name the commits.
```

In the same dry run, the answer named the commit that created the column and the one that first wrote to it, and then said the history gives no reason. That's the answer you want when there isn't one. A question with a wrong premise got the same treatment: asked why sign-in checks an invitation first, the agent said the premise doesn't hold, showed the two searches that found no invitation anywhere, and pointed at the enrollment check the question probably meant.

He also asks one every Monday, and it's worth stealing:

```text
What did I ship this week? Look at the Git log and group it by feature.
```

[The Stack and the First Route](narrowleaf-stack.md#read-the-five-files-that-matter) uses this move on the fresh scaffold, and [Research, plan, implement](planning-and-task-contracts.md#research-plan-implement) turns it into the first stage of a larger change.

## Say more by speaking

He doesn't type most of his prompts. He turns on the operating system's dictation and talks. On a Mac that's [Dictation](https://support.apple.com/guide/mac-help/use-dictation-mh40584/mac), and on Windows it's [voice typing](https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f).

The reason isn't speed. Specific prompts get better results, and a spoken prompt comes out longer than a typed one. The extra length is the constraints and the context you'd have skipped to save your wrists. Explain the task the way you'd explain it to another engineer standing at your desk.

## Plan first, then let it check its own work

Two habits from the talk carry most of the weight.

The first is asking for a plan before any code, and you don't need a special mode for it. A sentence does the job in any session and any harness:

```text
I want tasks to have an optional due date. Don't write code yet. Give me a
plan and wait for my approval.
```

In a dry run with read-only tools, that came back with what exists today, four decisions it needed, a recommendation for each, and no edits. [Planning and Task Contracts](planning-and-task-contracts.md#how-much-planning-does-this-need) covers how much planning a change deserves.

The second is the one this whole course leans on: give the agent a way to see its own result, and let it go around two or three times. Tests work, and so does a screenshot of the running page. His example is a design mock. Paste the image into the session, ask for it to be built, give the agent a browser it can drive, and by his account the second or third pass is close to exact. That's the [minimum closed loop](why-systems.md#the-minimum-closed-loop) with a picture as the check, and [Visual Review](visual-review.md) builds the Narrowleaf version of it.

## Teach it your tools, then share the setup

An agent can use any command line tool you can name. Tell it the tool exists and to read `--help` first, and it works out the rest. When you notice you've explained the same tool twice, write it into the instruction file.

Then make the setup something the whole team gets for free. His advice, when you're not sure where a piece of configuration belongs, is to start with the shared, checked-in version, because one person's ten minutes then pays off for everyone:

- **Instructions**: A short `CLAUDE.md` at the project root with the commands, the core files, and the decisions somebody would otherwise have to guess. Personal preferences go in `CLAUDE.local.md`. [User and Project Instructions](user-and-project-instructions.md) covers both.
- **Permissions**: When you keep getting asked about the same safe command, allow it in `.claude/settings.json` so nobody on the team gets asked again. A deny rule there blocks a command or a domain for everyone. [Claude Code's permissions documentation](https://code.claude.com/docs/en/permissions) has the rule syntax, and [The Enforcement Ladder](the-enforcement-ladder.md) covers when a rule beats a sentence.
- **MCP servers**: `claude mcp add` with `--scope project` writes the server into a `.mcp.json` file at the project root. Commit it, and each teammate is asked once to approve it. [Planning and Task Contracts](planning-and-task-contracts.md#set-up-the-linear-project) does this for Linear.
- **Reusable prompts**: The talk calls these slash commands. They've since become [skills](skills.md), which also load on demand.

## Keys worth knowing

A terminal doesn't advertise its shortcuts. These are the ones from the talk that are still there, as [Claude Code's interactive mode documentation](https://code.claude.com/docs/en/interactive-mode) describes them today.

| Key or command               | What it does                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| `Shift+Tab`                  | Cycles the permission mode. One press from the default accepts file edits without asking.      |
| `Esc`                        | Stops the agent mid-turn. It's always safe, and the session stays intact for your next prompt. |
| `Esc` twice, on an empty box | Opens the rewind menu. [Managing a Long Session](managing-a-long-session.md) covers rewinding. |
| `!` before a command         | Runs the shell command yourself and puts its output in the conversation.                       |
| `@` before a path            | Mentions a file or folder so it's read into context.                                           |
| `Ctrl+O`                     | Shows the full transcript, including tool output the main view folds away.                     |
| `claude --continue`          | Picks up the most recent conversation in this directory.                                       |
| `claude --resume`            | Opens a picker of earlier conversations.                                                       |

`Esc` is the one people under-use. You don't have to wait for a wrong turn to finish. Stop it, say what you wanted, and carry on.

## The agent as a Unix utility

`claude -p` runs one prompt without the interactive screen and prints the answer, which makes it something you can pipe into and out of:

```sh
git log --oneline -15 | claude -p "Group these commits by feature, one line per group."
```

Add `--output-format json` when a script reads the result, and `--allowedTools` to say which tools that one run may use. [Claude Code's documentation for running it programmatically](https://code.claude.com/docs/en/headless) lists the rest.

> [!WARNING] A `-p` run loads the project's configuration without asking
> Run this way, Claude Code loads the hooks and MCP servers a repository configures, with no trust prompt first. In a repository you didn't write, add `--bare`, which skips them. Bare mode doesn't use your subscription sign-in, so it needs an API key in `ANTHROPIC_API_KEY`.

[Goals and Loops](goals-and-loops.md) and [Routines and Schedules](routines-and-schedules.md) build on this mode.

## More than one at a time

The talk ends where the second half of this course begins. He runs one session at a time and says so, but the heaviest users he sees keep several checkouts of one repository, or several Git worktrees, with a session in each. [Worktrees](worktrees.md) is how Narrowleaf does it, including the parts that bite.

## What changed since the talk

- **Installing**: The talk installs with npm. The [recommended installer](https://code.claude.com/docs/en/setup) is now a script, and npm still works.
- **Seeing full output**: The talk says `Ctrl+R`. That key now searches your prompt history, and `Ctrl+O` shows the transcript.
- **Remembering something**: The talk types `#` to save a note into `CLAUDE.md`. The current documentation doesn't list that shortcut. Ask the agent to add the line to `CLAUDE.md`, or open the file with `/memory`.
- **`Esc` twice**: It used to jump back through history. Now it clears a draft if you've typed one, and opens the rewind menu if you haven't.
- **Slash commands**: Files in `.claude/commands/` still work, and new ones are written as skills.
- **The SDK**: What the talk calls the Claude Code SDK is the `-p` mode above, plus the Agent SDK for programs.

None of that changes the advice. Ask first, plan before code, give it a way to check itself, and put what you learn where the next session will find it.
