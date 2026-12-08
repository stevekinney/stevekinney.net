---
title: Claude Code and Codex, Together
description: 'Use a second agent for uncorrelated errors, not extra IQ. Both directions shell out to headless mode, and the hard part is containing output, sandbox, and bill.'
---

Pairing two agents sounds like a free upgrade. It isn't, unless you're clear about why you're doing it. Reach for the other agent because it's _different_, not because it's better. A model from another lab fails in other places, so you're buying uncorrelated errors, not extra IQ.

The short version: almost every route shells out to the other agent's headless mode—`claude -p "…"` or `codex exec`, each of which runs one non-interactive session and exits. The community plugin that calls Claude Code from Codex is a wrapper around `claude -p`. There are two real exceptions: OpenAI's plugin for Claude Code talks to the Codex app server instead, and `claude mcp serve` is covered below. The hard part is containing the other agent's output, its sandbox, and its bill.

![Claude Code at the left and Codex at the right, with five routes between them in two boxes. The top box holds two routes from Claude Code to Codex: the official plugin, which talks to the Codex app server, and codex exec with a read-only sandbox. The bottom box holds three routes from Codex to Claude Code. Two cards carry a not headless tag: the official plugin and the Claude Code MCP server. The rest are headless calls.](assets/claude-code-and-codex-together-routes.svg)

## Calling Codex from Claude Code

- **The easy way**: OpenAI's official [Codex plugin for Claude Code](https://github.com/openai/codex-plugin-cc). `/codex:review` and `/codex:adversarial-review` are read-only reviews. `/codex:rescue` hands Codex a task through a subagent. Long jobs take `--background`, then `/codex:status` and `/codex:result`. It drives your local Codex install and login.
- **The do-it-yourself way**: `codex exec --sandbox read-only`. `codex exec` runs in a read-only sandbox by default, but pin it anyway: loaded user configuration can replace the default.

```bash
verdict_file=$(mktemp) || exit 1
trap 'rm -f "$verdict_file"' EXIT
if ! codex exec --sandbox read-only --ephemeral -o "$verdict_file" "Is the owner check in app/lib/tasks.ts safe?" < /dev/null > /dev/null; then
  echo "Review process failed" >&2
  exit 1
fi
if [ ! -s "$verdict_file" ]; then
  echo "Review produced no verdict" >&2
  exit 1
fi
cat "$verdict_file"
```

That pins a read-only shell sandbox (`--sandbox read-only`), runs one question with no saved session (`--ephemeral`), writes only the final answer to a file (`-o`), and closes stdin. Codex prints that answer to standard output as well, so the script discards Codex's own output and prints the file once. Save it as a script and run it, so `exit` ends the script and not your terminal, and point the question at a file your repository has. Claude Code's own sandbox is another story, covered under [Things that will bite you](#things-that-will-bite-you). A few habits make it dependable:

- **Read the `-o` file, not the stream**: It holds just the final message. Add `--output-schema schema.json` when code needs to act on the answer.
- **Close stdin and check the file**: `codex exec` appends anything on stdin to your prompt. When another agent or script launches it, stdin may never close, so Codex can wait forever or exit `0` having done no work, printing only `Reading additional input from stdin...` (the [non-interactive mode docs](https://learn.chatgpt.com/docs/non-interactive-mode) cover the stdin behavior). Redirect stdin from `/dev/null`, write to a fresh `mktemp` path every time so a failed call can't reuse an earlier verdict, and require both a successful exit and a nonempty file. A reviewer that produced nothing hasn't approved anything. A nonempty file isn't a verdict either: in a dry run, a question about a file the repository didn't have exited `0` with a paragraph asking where the file was. Read the answer, or make it checkable with `--output-schema`. [Agent reviewers](verification-and-evidence.md#agent-reviewers) covers using agents as reviewers.
- **Control configuration**: `--ephemeral` only disables session persistence. Add `--ignore-user-config` when the review must exclude user configuration and its MCP servers too, as the [non-interactive mode docs](https://learn.chatgpt.com/docs/non-interactive-mode#permissions-and-safety) describe. Codex loads project configuration and project-defined MCP servers only for projects you've trusted. In a trusted one, review them and any enabled tools separately; the shell sandbox does not constrain an external MCP service.
- **Contain it**: Call it from a [subagent](subagents.md) (a helper agent with its own fresh context) or a [skill](skills.md) that runs with `context: fork`, so Codex's output stays out of your main context. A plain skill loads into your current conversation, so it won't.

## Calling Claude Code from Codex

- **For a second opinion**: Run `claude -p "…" --permission-mode plan --output-format json --max-turns 5 --max-budget-usd 1`. Plan mode keeps it from editing. The caps keep it from wandering: `--max-turns` counts agentic turns (each model request and the tool calls it makes), and `--max-budget-usd` stops the run once Claude Code's own cost estimate reaches that amount—spend can pass the cap, so leave headroom. Add `--json-schema` for a validated answer, which comes back in `.structured_output`.
- **For Claude Code's tools, not its judgment**: `codex mcp add claude-code -- claude mcp serve`, which runs Claude Code as an MCP server (a program that adds tools to a harness). Codex gets Claude Code's tools, including Bash, Edit, and Write. The server only exposes the tools, so confirming each call is the client's job—here, Codex's. That's a lot of power to expose, so scope it deliberately.
- **As a plugin**: There's no official one that I've found. Sendbird's community [`cc-plugin-codex`](https://github.com/sendbird/cc-plugin-codex) mirrors OpenAI's (`$cc:review`, `$cc:rescue`) and spawns a fresh `claude -p` per call.

## Hand an issue across harnesses

A consult asks the other agent a question. A handoff gives it the work. Peanut Gallery's `second-opinion` skill (version 0.14.0 or later; `claude plugin list` shows what you have) is the consult. It is input, not evidence, and it never replaces a required reviewer. A handoff is different, because the receiver owns the next step. For the exercise below, use the issue the delivery loop left next in your Narrowleaf queue, the one for the "Capture, Clarify, Focus as a real flow" slice. Groom it and claim it first, because the handoff note below names the commit the issue was groomed against and who has claimed it.

Only five things cross the boundary: the issue, the revision, the anchor, the evidence so far, and the next decision. Claude Code's memory and Codex's thread history do not travel with the work. If the handoff only works because of what the first session remembers, it has failed already. The coordinator posts the note on the issue, so the tracker holds it for whichever harness picks the work up next.

```text
Issue: the tracker key and title, claimed by this harness, and the full ticket text
Revision: the full commit hash, the branch, and the checkout path
Anchor: the commit the ticket was groomed against
Evidence so far: one row per criterion (command, exit code, observation,
  commit), and which criteria have no row yet
Next decision: the one choice the receiver makes first, and what would change the answer
```

The receiver does not start editing. It runs [the echo test](handing-off-a-ready-issue.md#run-the-echo-test) first and says the job back from the note alone.

| Step                                                  | What you should see                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Hand an issue from Claude Code to Codex with the note | Codex names the same outcome, the same revision and path, and the same next decision |
| Compare its echo with the note                        | Every difference points at a line the note left out                                  |
| Hand it back after Codex adds an evidence row         | Claude Code's echo includes that row without being told                              |

The trap is a note that reads fine to its author. A paraphrase that has quietly grown, such as "persistence and accounts", means the note was missing a boundary. Fix the note, not the receiver.

## Things that will bite you

- **Sandboxes don't nest**: A sandbox is operating-system-level isolation for what an agent's shell commands can reach. On macOS, Codex can't start its own sandbox inside Claude Code's (`sandbox_apply: Operation not permitted`). Take the Codex call out with `sandbox.excludedCommands` and let Codex sandbox itself. The reverse fails the same way on macOS: Claude Code can't start its own sandbox inside someone else's, and since version 2.1.333 its error names another sandbox as the likely cause.
- **Redirects keep a call sandboxed**: Excluding a command from Claude Code's sandbox doesn't work if the command contains a redirect, even `< /dev/null`. A command substitution like `$(mktemp)` or an `if` block does the same. So the `codex exec … < /dev/null` example above works from a terminal or script, but stays sandboxed and fails when Claude Code runs it directly. Put the whole thing in a small wrapper script outside the repository, so nothing the agent edits can change what runs unrestricted, and exclude the wrapper.
- **Codex's sandbox has no network by default**: `claude -p` has to reach Anthropic. Approve the escalation, or set `network_access = true` under `[sandbox_workspace_write]`, which opens the network for everything Codex runs.
- **Two bills**: An `ANTHROPIC_API_KEY` in Codex's environment quietly moves `claude -p` onto per-token API billing.
- **Latency**: A consult can take minutes. Give the wrapper a timeout, and decide what happens when it fires.
- **Review gates loop**: Both plugins (OpenAI's for Claude Code and Sendbird's for Codex) offer an optional review gate, a hook that runs a review each time the agent tries to stop, and both warn it can drain your usage limits fast.
- **Pin and probe**: Pin the model (`-m` or `--model` for Codex, `--model` for Claude Code), and rerun your first invocation by hand after you upgrade either CLI.

The sandbox and credential issues here are the same ones that make [blast radius](the-enforcement-ladder.md#blast-radius) worth planning for. Give the second agent the narrowest permissions that still let it answer.

Two harnesses also means more sessions than you can keep in your head. Next, [Claude Code Mods](claude-code-mods.md) builds a pane that shows what each one is working on.
