---
title: User and Project Instructions
description: 'Instruction files should cut ambiguity, not become a second spec. Write operational facts, know the scopes, and use permissions for real boundaries.'
---

Every project eventually grows an instruction file. It starts as five useful lines. A year later, it's four hundred lines of history, opinions, and half-obsolete advice, and nobody, human or agent, can say which of them still matter.

The fix is keeping that file small, specific, and honest about what it can't do.

## What the files are

Claude Code reads a Markdown file called `CLAUDE.md` at the start of every session. [Codex](https://learn.chatgpt.com/docs/codex/cli), OpenAI's coding harness, reads [`AGENTS.md`](https://learn.chatgpt.com/docs/agent-configuration/agents-md) the same way. Recent Claude Code versions also fall back to `AGENTS.md`, but only when there's no `CLAUDE.md` or `CLAUDE.local.md` (the personal, uncommitted variant covered under [Scopes](#scopes)) in your working directory or above it. I'll call whichever one your harness reads the _instruction file_. (The harness is the program wrapped around the model; a _session_ is one conversation with the agent.)

In Claude Code, instruction files in the working directory and its ancestors load at launch. Descendant `CLAUDE.md` files load on demand, when Claude reads, writes, or edits a file in those directories (a `cat` or `head` on a single file counts as a read), so they aren't all there during initial planning or exploration that only lists directories and searches across them. Before planning work in a subtree, tell the agent to read that subtree's instruction file. Claude Code's [memory documentation](https://code.claude.com/docs/en/memory) has the loading rules.

These files should reduce ambiguity. They should _not_ become a second, drifting specification.

## Scopes

You have a few layers to work with, from broad to narrow:

- **User scope**: Personal defaults across all your projects. That's `~/.claude/CLAUDE.md` in Claude Code and `~/.codex/AGENTS.md` in Codex.
- **Repository scope**: Shared architecture and commands for everyone working in this codebase.
- **Directory scope**: Local rules for one subtree. You can nest an instruction file in a subdirectory.
- **Task prompt**: The immediate goal and, ideally, the acceptance test.

You can also keep private preferences out of the shared file. In Claude Code, `CLAUDE.local.md` is loaded alongside `CLAUDE.md`, and you add it to `.gitignore`. One catch: because `CLAUDE.local.md` counts as a `CLAUDE.md`, adding one to a repository that relies on `AGENTS.md` stops Claude Code from reading `AGENTS.md`. To get both, set **Project instructions** in `/config` to `claude-md-and-agents-md`. In Codex, `AGENTS.override.md` _replaces_ `AGENTS.md` at its level, so it has to carry everything from the file it hides.

![Four bands from broad to narrow. User scope and repository scope sit above a red line and load at launch. Below the line, directory scope loads on demand, when Claude reads, writes, or edits a file there. Task prompt, the immediate goal and ideally the acceptance test, is the narrowest band. A dashed card for CLAUDE.local.md hangs off the repository band, loaded alongside CLAUDE.md and added to gitignore.](assets/user-and-project-instructions-scopes.svg)

What happens when two scopes disagree? Codex puts the files closest to your working directory last, and later guidance wins. Claude Code concatenates the files instead of overriding, and its documentation says that when two conflict, Claude may pick one arbitrarily. So don't write a conflict and trust precedence to settle it. Keep the scopes from contradicting each other. In Claude Code, `/doctor prompt-audit` will look for outdated and conflicting instructions across your files and propose edits, and it changes nothing until you tell it to.

## Write operational facts

You've probably heard this before, but just in case: prefer operational facts.

- "Run `pnpm test:billing` from `apps/api`" is a usable instruction.
- "Maintain high quality" is difficult to test and difficult to act on.

A good instruction has three parts, though the third only applies when there's something to check:

> When `$trigger`, do `$action`, then verify `$result`.

A more practical version:

> When editing invoice serialization, update the contract fixture and run its check.

Even better is a short list:

> - Before editing billing code, read `docs/billing-invariants.md`.
> - Run `pnpm test:billing` after changes.
> - Do not change public invoice fields without updating the API contract.

Each one tells the agent what to do, and most tell it how to know it worked. That's the same idea as a [task contract](planning-and-task-contracts.md), just scoped to a whole area of the codebase.

## A starter file for Narrowleaf

Here is a first `CLAUDE.md` for the Narrowleaf repository. Every line is a fact an agent cannot guess from the code, taken from the scaffold you create in [the stack lesson](narrowleaf-stack.md#scaffold-the-app). That's the next step, so read this as the target for now. You'll write the file, and commit it, as soon as the scaffold exists.

```markdown
# Narrowleaf

## Commands

Node.js 24 and pnpm. Do not use another package manager.

- `pnpm install`: install dependencies
- `pnpm run dev`: start the development server
- `pnpm run typecheck`: generate types, then type-check
- `pnpm run build`: production build
- `pnpm test`: Vitest, once the stack step has added it
- `pnpm run deploy`: builds, then runs `wrangler deploy`. Only when a ticket says to.

## Layout

- Routes are declared in `app/routes.ts`. Add a route there, not by file name.
- The Worker entry point is `workers/app.ts`.
- `worker-configuration.d.ts` is generated by `pnpm run cf-typegen`. Never edit it.

## Bindings

Read bindings with `import { env } from "cloudflare:workers"`. React Router 8 removed the load context, so do not use `context.cloudflare.env` or `getLoadContext`, even if a guide shows them.

## Never commit

`.dev.vars` and `.env` (local secrets), `.wrangler` and `.mf` (local state). Keep `.dev.vars.example`.
```

The file holds no style rules or anything the type checker enforces. When a rule keeps getting broken, move it up [the enforcement ladder](the-enforcement-ladder.md). Codex users put the same content in `AGENTS.md`.

It says nothing yet about where work or decisions are tracked, because there's nowhere to point. The file grows with the project: it gets a line about Linear when [the project exists there](planning-and-task-contracts.md#set-up-the-linear-project), and a line about decision records when [the vault does](where-state-lives.md#start-a-fresh-vault).

> [!NOTE] Cloudflare-specific: the Worker entry point, bindings, and local state
> A binding is a connection to something the platform provides, such as a secret or a store. The entry point and `.wrangler` folder exist because Narrowleaf runs on Workers. On a hosted Node.js server, the file would name the server's start file and read configuration through `process.env` or one configuration module. Name the one way to read configuration.

### Keep personal instructions out of the shared file

`CLAUDE.local.md`, at the project root, holds what is true only for you: your local URL, your preferred test data, your summary style. This waits for the scaffold too. Its `.gitignore` does not list `CLAUDE.local.md`, so from inside the Narrowleaf folder, add it before your next commit, then check:

```sh
echo 'CLAUDE.local.md' >> .gitignore
touch CLAUDE.local.md
git check-ignore CLAUDE.local.md
```

The last command should print `CLAUDE.local.md`. No output means Git would commit it.

The file exists only in the checkout where you created it. Once you work in more than one [worktree](worktrees.md), keep personal instructions in a file in your home directory and put one `@~/` import line in a small `CLAUDE.local.md` in each worktree. Claude Code asks you to approve the import the first time.

## Instructions are not security boundaries

"Never read `.env`" is an instruction. It's not a guarantee. The model usually follows it, and the one time it doesn't, nothing stops it.

When you need a real boundary, use permissions: settings that allow or deny specific tool calls, which the harness enforces whatever the model decides. We'll sort out when to use each in [The Enforcement Ladder](the-enforcement-ladder.md), and [Blast radius](the-enforcement-ladder.md#blast-radius) covers the damage an agent can do when a boundary is missing.

## The giant living wiki

The _giant living wiki_ is what an instruction file turns into when everything gets dumped in it and nobody prunes it. Too much always-loaded detail hides the few rules that _do_ matter.

Tell the agent where project documentation lives and when to read it. A short pointer beats pasting the document in.

If a block of instructions only applies to one kind of task, it might belong in a [skill](skills.md), which loads on demand instead of every time.

## Personal configuration in a shared repository

Instruction files are Markdown the model reads. _Settings_ files are different: they're JSON (TOML in Codex) that configure the harness itself, including permission rules, hooks, and environment variables. For settings that are yours alone, on top of the checked-in `.claude/settings.json`, Claude Code gives you `.claude/settings.local.json`, and it keeps the file out of Git when it creates it. Here's how the pieces line up across the two tools:

| Claude Code                   | Codex                  | Purpose                                                           |
| ----------------------------- | ---------------------- | ----------------------------------------------------------------- |
| `.claude/settings.json`       | `.codex/config.toml`   | Shared project settings (Codex reads it only in trusted projects) |
| `.claude/settings.local.json` | `.codex/config.toml`   | Project-level settings (the Claude Code file is yours alone)      |
| `CLAUDE.local.md`             | `AGENTS.override.md`   | Personal project instructions                                     |
| `CLAUDE.md`                   | `AGENTS.md`            | Shared project instructions (the instruction file)                |
| `~/.claude/settings.json`     | `~/.codex/config.toml` | User and global configuration                                     |
| `~/.claude/CLAUDE.md`         | `~/.codex/AGENTS.md`   | User and global instructions                                      |

The [Claude Code settings documentation](https://code.claude.com/docs/en/settings) lists where each file is read from.

> [!TIP] Repository-scoped skills without committing them
> If you're working in a shared repository and want your own repository-scoped skills or configuration, add their patterns to Git's local exclude file, which works like `.gitignore` but isn't checked in: `echo '.claude/skills/my-skill/' >> "$(git rev-parse --git-path info/exclude)"`. Ask Git for the path instead of typing `.git/info/exclude`: in a linked worktree, `.git` is a pointer file, so the hand-built path fails. Linked worktrees share the repository's exclude file.

The best instruction file is the shortest one that still prevents the mistakes you keep seeing. Next, [The Stack and the First Route](narrowleaf-stack.md) creates the repository this one goes in.
