---
title: Configuring Subagents
description: 'Every subagent frontmatter field in one line, the gotchas that fail silently, how to pick a model per stage, and how Claude Code differs from Codex.'
---

A subagent definition looks like a few lines of YAML. Most of the ways it goes wrong are silent: a misspelled field is ignored, a "read-only" agent can write files, a permission setting gets overridden by the parent. None of those produce an error.

This is the reference for the definition file. If you haven't yet, [Subagents](subagents.md) explains what one is for.

## Where definitions live

A definition is a Markdown file with YAML frontmatter (a block of key-value settings between two `---` lines) followed by the agent's instructions. It can live in:

- `.claude/agents/` for the project.
- `~/.claude/agents/` for you, across projects.
- The session-level `--agents` command-line option, which takes JSON.
- A plugin, which is a bundle of skills, hooks, and agents you install together.

Only `name` and `description` are required. The [subagent documentation](https://code.claude.com/docs/en/sub-agents) is the authority for the rest.

## Fields

The [agent editor](/experiments/agent-editor) lets you edit supported fields, checks the definition as you type, and exports it for Claude Code or Codex.

- `name`: Must be unique. It can't contain `:` or start with `-`. Project and user agent files must declare it; without it, Claude Code treats the file as adjacent documentation and skips registration. Only plugin agents fall back to the filename.
- `description`: Tells Claude when to delegate to this agent. Automatic delegation depends on it, so treat it as a routing rule.
- `tools`: An allowlist, as a comma-separated string or a YAML list. Listing `Agent` (the tool that starts subagents) lets the agent delegate. `Agent(researcher, analyst)` limits it to those agents, but only when the agent runs the whole session with `--agent`. In an ordinary subagent definition, the parenthesized list is ignored.
- `disallowedTools`: Removes tools from the inherited set. A name pattern like `mcp__*` (every tool an MCP server supplies) works. A pattern with a specifier, like `Bash(git push *)`, removes the _whole_ tool, not just that command. For command-level blocks, use a deny rule in your settings instead.
- `permissionMode`: How much the agent may do without asking. `default` asks before edits and commands. `acceptEdits` auto-approves file edits. `plan` is read-only planning. `auto` lets a classifier (a background model check) approve actions it judges safe. `bypassPermissions` skips prompts, but from 2.1.267 a subagent only runs in it when the main conversation already does; set it under a `default` or `dontAsk` parent and the agent keeps the parent's mode. `dontAsk` auto-denies any call that would otherwise prompt. Unset, the agent uses the session's mode. Heads up: if the parent is in `auto`, `acceptEdits`, or `bypassPermissions`, the subagent runs in that mode and ignores its own setting, so a `plan` reviewer isn't read-only under `auto`. It cuts the other way too: under a parent in `plan`, the subagent stays in plan mode whatever it declares. See the [permissions documentation](https://code.claude.com/docs/en/permissions) for what each mode does.
- `model`: `sonnet`, `opus`, `haiku`, `fable`, a full model ID, or `inherit` to use the parent's.
- `effort`: How hard the model thinks: `low`, `medium`, `high`, `xhigh`, or `max`.
- `maxTurns`: Stops the agent after N agentic turns (one model request plus the tool calls it makes). Output that hits the cap is marked partial.
- `autoCompactWindow`: On v2.1.296+, makes this agent auto-compact (summarize its own history to free up context) earlier, at a token count you choose. It only lowers the window, never raises it, and it takes a plain integer of `100000` or more. Write `200000`, not `200k`: Claude Code reads `200k` as 200 and ignores the field.
- `background`: `true` keeps the agent in the background even when Claude asks to wait for it. Without it, subagents Claude spawns from your main conversation still start in the background. That comes with fork mode, the setting that lets Claude start forks (subagents that begin with a copy of your conversation). From 2.1.302, fork mode is on by default in headless (`claude -p`) and SDK runs, the desktop app, and VS Code, not only the interactive terminal. In `claude -p` and the SDK, Claude can still choose to wait when it needs the result before continuing. In an interactive terminal, VS Code, or desktop session, it can wait once you turn fork mode off with `CLAUDE_CODE_FORK_SUBAGENT=0`. Set `background` when a worker must stay in the background; see the [scheduling rules](https://code.claude.com/docs/en/sub-agents#run-subagents-in-foreground-or-background).
- `isolation`: `worktree` runs the agent in its own git worktree (an extra checkout of the same repository, in its own directory). By default it branches from your default branch, not your current `HEAD`. To branch from your current commit, set `worktree.baseRef` to `"head"` in your Claude Code settings, or name the exact commit in the assignment and have the worker check it out first. ([Things that will bite you](worktrees.md#things-that-will-bite-you) covers this trap.)
- `initialPrompt`: Auto-submits the first message when the agent runs as the main session with `--agent`.
- `skills`: [Skills](skills.md) to preload at startup. It doesn't restrict which others the agent can reach.
- `mcpServers`: MCP server names or inline definitions scoped to this agent. (An MCP server is a program that adds tools to the harness over the [Model Context Protocol](https://modelcontextprotocol.io/).)
- `hooks`: Lifecycle [hooks](hooks.md) scoped to this agent.
- `memory`: Gives the agent a persistent memory directory. Set it to `user`, `project`, or `local`:
  - `user` stores it under `~/.claude/agent-memory/<agent-name>/`.
  - `project` stores it under `.claude/agent-memory/<agent-name>/`, which can be committed to the repository.
  - `local` stores it under `.claude/agent-memory-local/<agent-name>/`, which stays out of version control.
- `omitClaudeMd`: On v2.1.271+, skips user, project, and local `CLAUDE.md` instructions for a spawned subagent. Managed policy still loads for ordinary definitions; managed definitions can omit it too. It's ignored when the definition runs as the main session through `--agent` or the `agent` setting. It doesn't give you a blank slate, either: a subdirectory's `CLAUDE.md` and matching path-scoped rules still load when the agent works with files there. See the [frontmatter reference](https://code.claude.com/docs/en/sub-agents#frontmatter-reference).
- `color`: Terminal display color, such as `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, or `cyan`.
- `experimental.cacheTtl`: `5m` or `1h`, the lifetime of this one agent's [prompt cache](caching-and-cost.md). The `subagentPromptCacheTtl` setting does the same job session-wide for everything outside your main conversation, and per Claude Code's [prompt caching documentation](https://code.claude.com/docs/en/prompt-caching), it wins when both are set.

## Gotchas

- **Omitting `tools` inherits everything**: The subagent gets whatever the parent has. To make a leaf worker that can't delegate any further, list `tools` explicitly and leave `Agent` out.
- **Bash is the soft spot**: A shell can write files, so a "read-only" agent with `Bash` isn't. Back it with a settings deny rule, a `PreToolUse` hook (a script that runs before a tool call), or the sandbox (operating-system-level isolation that limits what files and network the agent's shell commands can reach, no matter what the model decides).
- **Model selection takes the first match**: The definition's `model` is only the second of four sources, and forks always run on the parent's model no matter what. [Which model a subagent runs on](#which-model-a-subagent-runs-on) has the full order.
- **Unknown fields fail silently**: Write `max_turns` instead of `maxTurns`, and it's ignored without so much as a warning. From 2.1.296, you can at least catch it after the fact: run `claude --debug` and search the debug log for `does not recognize or apply`. It names the fields it skipped and, when one is close, the field you probably meant.
- **Plugin agents drop fields**: `hooks`, `mcpServers`, `permissionMode`, and `initialPrompt` all get dropped from agents that ship in a plugin.
- **Background by default**: With fork mode on (the default nearly everywhere from 2.1.302), subagents start in the background, and some tools are unavailable there. The `background` field above covers when Claude can wait for one instead. `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` makes Claude wait for every subagent, and turns off background commands too. In an interactive session, a subagent's permission request shows up in the main session, labeled with the subagent, and the worker waits for your answer. An unattended run may have nobody to answer, so define how it reports a blocked action instead of granting broader access to dodge the prompt.
- **Limits**: At least 20 subagents running at once and three layers of nesting by default (a subagent starting subagents, which start more). Four children per agent across three layers is 4 + 16 + 64 = 84 workers. (Please don't.)

## Which model a subagent runs on

The `model:` line in a definition doesn't guarantee that model. From Claude Code 2.1.251 on, for a custom agent, the first source that's set wins: the model passed at spawn time, the definition's `model:` (`inherit` means the parent's model), the `CLAUDE_CODE_SUBAGENT_MODEL` environment variable (`inherit` is the same as unset), and then the parent's model (the main conversation's, or the spawning subagent's for a nested one).

![A ladder of four model sources, checked from top to bottom, with a not set arrow between each pair. First the model passed at spawn time, then the definition's model line, highlighted in red as only the second source. Third is the CLAUDE_CODE_SUBAGENT_MODEL environment variable, and last is the parent's model. A separate card on the right shows forks always running on the parent's model.](assets/subagent-configuration-model-precedence.svg)

Before 2.1.251, the environment variable sat at the top and overrode everything. Same files, opposite answer, and no warning either way:

| `CLAUDE_CODE_SUBAGENT_MODEL=haiku`, plus... | Before 2.1.251 | 2.1.251 and later    |
| ------------------------------------------- | -------------- | -------------------- |
| A definition with `model: opus`             | Haiku          | Opus                 |
| A model passed at spawn time                | Haiku          | The spawn-time model |
| Nothing else                                | Haiku          | Haiku                |
| The variable unset, nothing else            | The main model | The main model       |

To get the old behavior back, 2.1.257 added `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`. It applies the variable's model to every subagent and ignores definitions and spawn-time models. If the variable isn't set, subagents get the main model, except the built-in Explore agent, which keeps its usual one. Forks and skills running with `model: inherit` are exempt. On 2.1.251 through 2.1.256 the flag doesn't exist, so it silently does nothing.

The built-in agents follow their own rules. Explore inherits the main model, capped at Opus on a subscription, a Console account, or an LLM gateway (before 2.1.198 it always ran on Haiku). Plan runs on the main model. The environment variable alone doesn't move either one; with the variable set and `FORCE` on, it does. A project or user agent with the same name as a built-in replaces it and follows the custom-agent order above.

Don't trust the order; check it. From 2.1.243, `/tasks` shows the model each subagent actually ran on. Last verified: 2026-10-04 against Claude Code 2.1.289.

## Choosing a model per stage

Pick the model by what a mistake at that stage costs. (Luna and Sol are OpenAI's models, roughly where Haiku and Sonnet sit on the Claude side.)

| Stage      | Examples                                                   | Cost of a mistake                                     | Claude Code `model` | Codex-side equivalent |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------------- | ------------------- | --------------------- |
| Mechanical | Listing files, extracting fields, grepping a known pattern | Low: checkable by hand in seconds                     | `haiku`             | Luna                  |
| Discovery  | "Find bugs in this module"                                 | High and invisible: a miss never reaches verification | `sonnet`            | Sol                   |
| Judging    | Refuting a finding, scoring competing approaches           | High: nothing checks the checker                      | `opus`              | Sol                   |
| Synthesis  | Merging findings, writing the final report                 | Highest: it's the version someone acts on             | `opus`              | Sol                   |

For narrow but careful work, raise the `effort` field before moving to a bigger model. Compare cost per accepted result, not per run. [Prompt Caching and Cost](caching-and-cost.md) has the prices behind these names.

## Claude Code versus Codex

The biggest difference is who decides to delegate.

Claude Code delegates on its own judgment: it reads each agent's `description` to route work, and you can force a choice with an @-mention or `--agent`. You tune the model's judgment.

[Codex](https://learn.chatgpt.com/docs/agent-configuration/subagents) delegates when you ask directly or when applicable `AGENTS.md` or skill instructions request it. You can name the agents in the prompt, but check those standing instructions too: they can trigger parallel work without a new request each turn. Codex runs the agents and gathers their results, and every worker adds token usage and concurrency.

For a reviewer that reports findings and leaves fixes to the parent agent, save this as `.codex/agents/code-reviewer.toml` in the project:

```toml
name = "code-reviewer"
description = "Reviews code changes and reports findings with file and line references."
developer_instructions = """
Review the changes and report problems with file and line references.
Leave file edits to the parent agent.
"""

[features]
shell_tool = false
```

The feature setting removes the shell tool. For enforced filesystem write restrictions, set a read-only sandbox on the parent session. A custom agent inherits the parent's sandbox and approval settings. [Codex subagent configuration](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agent-file-schema)

[Delegating well](subagents.md#delegating-well) covers how to write the assignment these definitions get handed.

Set `tools`, set `model`, and check `/tasks`. Don't trust the defaults.
