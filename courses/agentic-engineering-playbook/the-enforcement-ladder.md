---
title: The Enforcement Ladder
description: 'Rules sit on rungs from asking to refusing. Pick the rung each rule needs, and cut a leg of the lethal trifecta before a prompt injection finds it.'
---

Every rule you give an agent has a strength. "Please don't touch the generated files" and "the agent can't write to that directory" are both rules, and they're nowhere near the same thing.

The mistake is putting an important rule on a weak rung and assuming it's enforced. Here's a way to tell which is which.

## The rungs

The table runs from weakest at the top to strongest at the bottom. Each rung down refuses in more places and is harder for anyone—the model, you, or a teammate—to route around. So "move a rule down" means "make it stronger."

![A ladder of eight rungs, weakest at the top. The top four only ask: something you said in the chat, auto memory, CLAUDE.md or AGENTS.md, and a skill. A red line crosses the ladder. The four rungs below it refuse: a permission rule at the tool boundary, a hook at one lifecycle event, a required CI check for everyone at the integration boundary, and the OS, the sandbox, or the network no matter what the model thinks.](assets/the-enforcement-ladder-rungs.svg)

| Rung                                  | What it can do                                     |
| ------------------------------------- | -------------------------------------------------- |
| Something you said in the chat        | Ask, until the next compaction, when it may vanish |
| Auto memory                           | Ask, on your machine only                          |
| `CLAUDE.md` (or `AGENTS.md` in Codex) | Ask, every session, assuming it actually loads     |
| A skill                               | Ask, if it activates                               |
| A permission rule                     | Refuse at the tool boundary                        |
| A hook                                | Refuse at one lifecycle event                      |
| A required CI check                   | Refuse for everyone, at the integration boundary   |
| The OS, the sandbox, or the network   | Refuse no matter what the model thinks             |

The glossary for that table:

- **Compaction**: Replacing the conversation so far with a summary to free up context. Details can get lost. See [Managing a Long Session](managing-a-long-session.md).
- **Auto memory**: Notes the harness saves for itself between sessions. They live on your machine, so teammates don't get them.
- **`CLAUDE.md` (or `AGENTS.md` in Codex)**: The instruction file the harness loads by directory scope. Claude Code discovers files in subdirectories on demand. See [User and Project Instructions](user-and-project-instructions.md).
- **A skill**: Packaged instructions the agent loads when a task matches. Loading is the agent's call, unless you invoke it yourself. See [Skills](skills.md).
- **A permission rule**: A setting that allows or denies a specific tool call. The harness enforces it whatever the model decides.
- **A hook**: A script the harness runs at a set point. See [Hooks](hooks.md).
- **A required CI check**: A check continuous integration runs on every push that must pass before a merge.
- **The OS, the sandbox, or the network**: Limits outside the harness entirely, like file permissions or a blocked network route. A sandbox is operating-system-level isolation that limits which files and network the agent's shell commands can reach, no matter what the model decides.

Everything above the permission rule is a request. Everything from the permission rule down is a refusal. That's the line.

Permission rules and hooks are neighbors at the harness layer, and they're the one pair where lower on the table doesn't mean stronger. A hook is more expressive: it can inspect content and state, which a pattern can't. A permission deny is simpler and wins any tie, because a hook's `allow` can't override it. Use the deny when a plain yes or no is enough, and the hook when the decision depends on what's inside the call.

One catch in Claude Code: on a setup with no managed settings, no `managed-mcp.json` file, and no Team or Enterprise login, a [mod](claude-code-mods.md#security-and-governance) you install can approve a call that a hook blocked, and some calls that a deny rule refuses. A mod is unsandboxed code running as you, so installing one is a trust decision.

## Which rung does this one need?

Put each rule on the weakest rung that reliably holds it.

- **Formatting** goes to a formatter, run by a hook. That's the hook rung.
- **Forbidden imports** go to [the linter](linting-for-agents.md#encode-one-architecture-boundary), enforced as a [required CI check](github-actions-for-agents.md#prove-the-revision-you-will-merge). That's the CI rung.
- **"Don't write to production"** goes to the credentials. The agent shouldn't _have_ them. That's the OS-and-network rung.
- **Judgment calls** are what prose is for.

If a mistake would be expensive and a sentence is your only defense, you have a rule on the wrong rung. Move it down the table, or take away the thing that makes the mistake possible.

## Pick a rung for the first side quest

The first time a worker goes off the ticket, walk the mistake down the table. Here is one that can happen in Narrowleaf once a second checkout is running on the same machine. A worker is asked to make a captured task survive a reload. Its first check fails, so it starts a second dev server. The default port is taken, so the new server quietly lands on another one, and the browser check keeps opening the old URL. That page belongs to an older checkout, so the check passes, and the evidence row says so. The diff is fine. The evidence is about the wrong app.

- **Chat**: "Don't start another server" holds until the next compaction. The worker never saw it, because it was said in the first session.
- **`CLAUDE.md`**: A line saying to use the repository's dev command and stop if the port is busy. It's a request.
- **A skill**: A launch skill that starts the app and reports the URL and the checkout it belongs to. Better, but only when it loads.
- **A permission rule**: Deny starting a server directly, and allow it only through the launcher. This refuses, but a pattern can't tell whether a server is already running for this checkout, so it blocks too much or too little.
- **A hook**: Before any shell command that starts a server, check whether this checkout already has one and exit `2` if it does. This knows the state, and it refuses at the one moment that matters.
- **A required check**: Too late. CI never sees a stray local server.
- **The OS or the network**: Give each checkout its own name and port so two servers cannot collide, which is what [Portless](portless.md) does. It's the strongest fix, and we set it up when we run work in parallel.

The cheapest rung that would have held is the hook. It needs state, so the permission rule cannot do the job, and it costs one short script. Say "use the launcher" in the ticket too, since that is free. Then look for the hook's refusal in a transcript. [A hook can fail open](#a-hook-can-fail-open), as the next section shows.

## A hook can fail open

Hooks are strong, but they're software, and software has bugs. Here's one of mine.

I keep my notes in a vault, a folder of Markdown files, and I wrote a guard hook, `vault-destructive-fs-guard.sh`, that blocks destructive file commands aimed at it. It had a test. It worked.

Then I had agents audit my sessions. The guard crashed whenever a line of a command began with something that looked like a flag. The classic case was a multi-line `gh pr create` (GitHub's CLI for opening a pull request) with a line starting with `--title`. On macOS, a `basename` call inside the script rejected the option-shaped word and the script died.

Here's the part that matters. A crash exits `1`, and both Claude Code and Codex treat that as a non-blocking error: the action proceeds. So the whole command went through unchecked, including a vault `rm` later in the same command. By default, only exit `2` blocks; the other way to block is a JSON decision printed to stdout, as the [hooks lesson](hooks.md) explains. Claude Code v2.1.295 and later adds a third option: set `"onFailure": "block"` on the hook, and a crash becomes a refusal instead of a shrug.

It crashed in 135 sessions between July and September 2026. The test never caught it, because the test never fed the guard a multi-line command. Your tests are exactly as good as their inputs. I fixed it on 2026-09-23 and added regression tests for exactly that case.

The lesson isn't "don't use hooks." It's three smaller ones:

- **A hook that crashes doesn't block**: If a guard has to hold, it has to fail _closed_: catch its own errors and exit `2` on purpose. In Claude Code, also set `"onFailure": "block"`, so a timeout or a missing script—failures the script can't catch itself—blocks the call instead of letting it through. Codex has no equivalent, so there the script has to do it alone. [Writing Good Hooks](writing-good-hooks.md) covers choosing failure behavior.
- **A test only covers what you fed it**: Feed guards the ugly inputs: multi-line commands, odd filenames, empty strings.
- **Check the logs**: Writing a rule down isn't enforcing it. Make the rule executable, then go look at whether it stopped anything. In Claude Code, a guard that failed open leaves a `<hook name> hook failed` notice in the transcript, and `claude --debug` logs hook execution details to `~/.claude/debug/<session-id>.txt`.

The [hooks documentation](https://code.claude.com/docs/en/hooks) covers debugging, and [Hooks in Practice](hooks-in-practice.md) has more ways guards fail.

## Blast radius

Every rung from the permission rule down is a wall the agent can't talk, trick, or reason its way past. The **blast radius** is everything a mistake can reach, and the walls are what shrink it.

Simon Willison's [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/) says an agent is exploitable when it has all three of these at once: **untrusted content** (an issue, a web page, a dependency's README, a tool result), **private data** (your code, secrets, or customers' data), and **a way out** (network access, a `git push`, a public comment). The attack is **prompt injection**: someone hides instructions in content the agent reads, and the agent follows them.

A coding agent has all three by default. Your only choice is which leg to cut, and you have to cut it structurally. Telling the agent to ignore untrusted instructions is a request made to the very faculty the payload is addressing. The same goes for auto mode. When Johann Rehberger [reported a prompt injection chain that got past it](https://embracethered.com/blog/posts/2026/breaking-claude-code-opus-5-and-automode/), Anthropic's position, as he relays it, was that auto mode is a convenience feature backed by a best-effort classifier, not a security guarantee.

![Three overlapping circles labeled untrusted content, private data, and a way out. Where all three meet, a red label reads exploitable by default, because a coding agent has all three. On the right, three cards each name a structural cut that removes one leg: split readers from doers, isolate the whole process, and cut the way out. A dashed card below warns about deferred execution, such as core.fsmonitor in a git config, which is a way out you did not count.](assets/the-enforcement-ladder-lethal-trifecta.svg)

- **Cut the way out**: Default-deny network egress. `Bash(curl *)` isn't a network boundary, and an allowlisted domain that accepts uploads, like `gist.github.com`, is an exfiltration channel.
- **Isolate the whole process**: A container or virtual machine, with host credentials outside it and no sensitive data in the workspace. That cuts the private-data leg.
- **Split readers from doers**: A read-only [subagent](subagents.md) processes the untrusted content and hands back only closed values, like a fixed set of classifications. A free-text summary can still carry the payload. That keeps untrusted content away from the agent that can act.
- **Watch for deferred execution**: Anything the agent writes that something _outside_ the sandbox runs later is a way out you didn't count. `core.fsmonitor` in a cloned repository's `.git/config` is a command Git runs with no prompt.

### Secrets

The only safe credential is one the agent can't read. A sandbox still inherits your environment, so a token you exported before launching is one `echo` away, and a `Read(**/.env*)` deny rule is friction, not a boundary.

Claude Code can scrub some of it for you: [`sandbox.credentials`](https://code.claude.com/docs/en/sandboxing) unsets the variables you list before each sandboxed command, and `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` strips recognized credentials from every subprocess. Neither is complete. The first protects only what you list, and the second leaves GitHub tokens in place so `gh` keeps working. So launch the agent with a clean environment. I don't keep credentials in my shell at all: anything that needs a token goes through a wrapper that pulls it from the macOS Keychain for that one command. If something leaks, rotate first and investigate second.

Start sandboxed, raise autonomy per repository, and keep a prompt on the irreversible stuff, like `git push`, `gh pr merge`, and `npm publish`. Put each rule on the weakest rung that reliably holds it, then verify it fires.
