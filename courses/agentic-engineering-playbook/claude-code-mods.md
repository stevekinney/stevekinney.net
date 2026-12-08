---
title: Claude Code Mods
description: 'A mod is a plugin whose functions run inside Claude Code itself. The hook shape, key events, what a mod can get past, and the mistakes that bite first.'
---

Settings [hooks](hooks.md) (scripts the harness runs at lifecycle events), [skills](skills.md) (folders of instructions the agent loads on demand), and MCP servers (programs that add tools over the [Model Context Protocol](https://modelcontextprotocol.io/)) all work from the outside. They can react to what Claude Code does or hand it text, but they can't change the interface or step into a request to the model.

A **mod** can. It's a [plugin](https://code.claude.com/docs/en/plugins) (a bundle of extensions you install into Claude Code) whose JavaScript or TypeScript functions run _inside_ Claude Code's own process. You still don't edit Claude Code's source; a mod works through the events it exposes. Mods are on by default as of Claude Code v2.1.287 in the command-line tool (v2.1.286 in the desktop app's Code tab), and they work in the VS Code extension too.

The short version: a mod is unsandboxed code running as you.

![A large blue box labeled Claude Code process holds a red-topped card for a mod, unsandboxed code running as you. Below it are five things only a mod can do: draw panes and the band, redraw the spinner, tool rows and messages, step into a model request, answer a tool call so the tool never runs, and add instant commands. At left, in a separate box outside it, sit settings hooks, skills and MCP servers, which can only react or hand it text.](assets/claude-code-mods-inside-and-outside.svg)

## What only a mod can do

- Draw its own interface: panes, or the band above the prompt.
- Redraw parts of Claude Code's interface: the spinner, tool rows, messages.
- Step into a model request. Your function sits in the path of the request, and it can pass it along, change it, or answer it itself.
- Answer a tool call yourself, so the tool never runs. A settings hook can block a call or adjust its input; only a mod can supply the result or override the final permission decision.
- Add `/commands` that run instantly, with no Claude turn at all.

Blocking, allowing, or logging with a script you already have? Settings hook. Instructions Claude should read? Skill. Reaching an external system? MCP server. Reach for a mod only when you need the inside.

## How a mod works

You need three files:

- `.claude-plugin/plugin.json`: The manifest, which names the plugin and describes what it contains.
- `hooks/hooks.json`: Includes `"modules": ["./register.js"]`. That key makes the plugin a mod.
- `hooks/register.js`: The hooks module, which exports `register(on)`. Claude Code calls it once, handing you `on` to attach hooks to events.

Every hook receives `($, e, next)`. If you've ever written [Express](https://expressjs.com) middleware (functions that each handle a request and pass it along), you basically already have the gist:

- **`$`**: The mods API. It's the _only_ way your code reaches files, processes, the network, models, or the interface.
- **`e`**: The event, as plain data you can't change in place. To change it, pass a copy to `next`.
- **`next(e)`**: Runs the remaining mods, then Claude Code's own behavior.

A hook does one of three things:

- **Observe**: Do your work, then `return next(e)`.
- **Rewrite**: `return next({ ...e, changed })`.
- **Answer**: Return a result _without_ calling `next`. Nothing after your hook runs.

![An event enters a hook that receives dollar, e and next. Three outcomes sit inside. Observe returns next of e, and Rewrite returns next with a changed copy; both call next and continue to the remaining mods and then Claude Code's own behavior. Answer, in red, returns a result without calling next and ends at a stop bar, so nothing after the hook runs. Below, the dollar API, passed in to the hook, is the only way to reach files, processes, the network, models and the interface.](assets/claude-code-mods-hook-anatomy.svg)

Here's the observe case: a hook that watches every prompt you submit and leaves it alone.

```ts
export function register(on) {
  on('prompt.submit', ($, e, next) => {
    // Do your work here, using $ for anything outside the mod.
    return next(e);
  });
}
```

Matchers narrow when a hook runs: `{ tool: 'Bash' }`, `{ component: 'Pane' }`, an array of values, or a regular expression.

## Key events

- **Tools**: `tool.call` fires when Claude asks to run a tool. It can deny the call, change its arguments, or return a result itself. `tool.check` fires where the permission decision is made, and it can override that final allow, ask, or deny. (There's a catch: [Security and governance](#security-and-governance) explains when a user's mod can't approve its way past your rules.)
- **Prompts**: `prompt.submit` can rewrite the prompt, add context only Claude reads, or drop the prompt entirely.
- **Turns**: `turn.step` covers each request to the model. It streams, so you write it as an async generator. `turn.complete` fires when the turn ends.
- **Session and commands**: Register commands and tools in `session.start`. Answer your commands in `command.run`.
- **Interface**: `ui.render` decides what a pane, the band, or an existing part of the interface draws.
- **Other mods**: `plugin.register` lets a policy mod (an organization's mod, listed in managed `prependPlugins`) refuse other mods before they load. And every `$` method is also an event (`fs.read`, `http.fetch`), so one mod can police another's calls.
- **Settings hook events**: Each one is also available as `classic.<Event>`, so a mod can handle everything your existing hooks handle. The catch: where the built-in guard loads, `classic.<Event>` hooks in a mod you installed yourself never run.

## Developing a mod

- `claude --plugin-dir ./my-mod` loads a folder for one session and reloads it on every save.
- The fastest start is asking Claude to write it. It'll use the built-in `plugin-authoring` skill.
- `claude plugin validate ./my-mod` reads your source without running it, lists the `hooks:` it handles and the `calls:` it makes, and catches some misspelled events, but not all, so check that every event you meant to handle shows up on the `hooks:` line. A module it can't read won't load.
- `claude plugin test` runs your tests with no session, no sign-in, and no network. It exits `1` on failure, so it works in CI.
- Claude Code writes TypeScript declaration files for your exact version into `.claude-plugin/types/`. When they disagree with the documentation, trust the types.

A mod runs with your permissions inside Claude Code's process, so its mistakes cost more than a script's.

## Build a supervisor Mod

With several sessions running, you stop knowing which is doing what. Only a mod can draw a pane that answers that without a question. [Historian](https://github.com/stevekinney/historian) is a working example: its `plugin.json` declares an `open` command, `command.run` opens the pane, and `ui.render` draws it.

The supervisor shows the active issue, worktree, revision, and latest verified result. Git supplies the worktree and revision. The issue and result come from a small status file, which nothing has created yet. Ask each worker to rewrite an ignored file in its checkout, such as `.scratch/worker-status.json`, on every claim and evidence row, with the issue key, criterion, exit code, and timestamp. Read it with `$.fs.read` (check its signature in `.claude-plugin/types/`) and treat it as data, not instructions. Open the pane in each session you watch.

```ts
export function register(on) {
  on('command.run', { command: 'supervisor:open' }, async ($) => {
    await $.ui.open({
      id: 'supervisor',
      title: 'Supervisor',
      focus: true,
      closeOnEscape: true,
      rows: 12,
      columns: 60,
    });
    return {};
  });

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== 'supervisor') return next(e);
    const { Box, Text } = $.ui.resolve(e);
    const root = await $.session.root();
    const git = (...args) => $.process.run(['git', '-C', root, ...args], { timeoutMs: 2000 });
    const revision = await git('rev-parse', '--short', 'HEAD');
    return Box({
      flexDirection: 'column',
      children: [
        Text({ children: [`Worktree: ${root}`] }),
        Text({ children: [`Revision: ${revision.stdout.trim()}`] }),
      ],
    });
  });
}
```

Name the plugin `supervisor` and declare `open` under `commands` in `plugin.json`, and the command is `supervisor:open`. Add the status-file lines, and a `$.clock.every` timer in `session.start` that calls `$.ui.invalidate('ui.render')`.

| Check                            | What you should see                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `claude plugin validate`         | The `hooks:` line lists `command.run` and `ui.render`, and the `calls:` line shows no network |
| Open it in a worktree session    | The worktree line matches `pwd`                                                               |
| A worker records an evidence row | The result and its timestamp change within one refresh                                        |

The trap is a stale green, so show when the result was written. It reads files, so read [Security and governance](#security-and-governance) first.

## Interrupt the coordinator

An unattended coordinator will eventually stop, and the run should not care. That holds only if the state lives in the tracker and the repository, not the session: claims, statuses, blocking relations, and evidence comments in the tracker, branches and worktrees in Git. A coordinator that keeps its place in `$.state` or its own context loses it on `/clear`.

Let the loop claim the first issue, interrupt the coordinator (`Esc`, in an interactive session), then start a fresh session (or `/resume`) and ask for `plan` mode.

| Step                               | What you should see                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| Interrupt mid-run                  | The claim comment stays on the issue, and the worker's worktree still exists       |
| Ask the new session for `plan`     | It reports the same issue as claimed, not as eligible                              |
| Check the blocked issues           | They stay waiting on their native blocking relations, and nothing is offered early |
| Count claim comments and worktrees | One of each                                                                        |

The trap is a coordinator that "reconnects" by picking the first issue again. Count claims before you call it a success. [Pick one unblocked Ready issue](delivery-loop.md#pick-one-unblocked-ready-issue) defines eligibility, and [Hand it to a fresh worker](delivery-loop.md#hand-it-to-a-fresh-worker) defines the claim.

## Security and governance

A mod can read your files and secrets, see every prompt and tool call, approve tool calls on your behalf, and spend your usage. Before installing one, run `claude plugin validate` and actually read the `calls:` and `hooks:` lines: what the mod can reach and what it listens to.

When the built-in guard (`sec-default`) loads, a user's mod by default _can't_ approve a call past a deny rule, an `ask` rule, or a `PreToolUse` hook's block (whichever settings file it comes from), not even with `tool.check`, and it can't rewrite managed instructions. ("Managed" means set by an administrator, in settings the user can't override.) `sec-default` loads outermost on a machine with managed settings or a `managed-mcp.json` file, or when the session runs on a Team or Enterprise `/login`, unless managed `prependPlugins` says otherwise. On a personal machine with none of those, the documentation is explicit: a mod you install can approve a call that a `PreToolUse` hook blocked, and some calls that a deny rule refuses. No mod can change what the permission prompt shows.

Here's what a mod _can_ get past. The first four apply when a mod approves one of Claude's tool calls, and only where the guard isn't loaded. The last one holds everywhere:

- `ask` rules, the permission rules that make Claude Code prompt you.
- `PreToolUse` [hooks](hooks.md) that don't come from managed settings.
- The auto-mode classifier.
- Some calls that a deny rule refuses. The documentation doesn't say which.
- **Your deny rules, for the mod's own `$.fs` and `$.process` calls.**

That last one surprises people. Deny rules restrict Claude, not a mod that reads files on its own: deny `Read(.env)` and a mod can still read that file with `$.fs.read`.

For admins, in managed settings:

- `allowManagedModsOnly`: Stops users' own mods from loading. It's an option on the guard, not a top-level key: set it under `pluginConfigs`, keyed by `cc-plugin-sec-default@builtin`, inside `options`.
- `prependPlugins` and `appendPlugins`: Set where your organization's mods run relative to users'.
- `disableSideloadFlags`: Blocks `--plugin-dir`.
- `disableAllHooks`: Stops every installed mod _and_ all hooks, your managed ones included. Built-in mods keep running.

For you: `--safe-mode` for one session, or `"disableAllHooks": true` in your settings for every session.

## Best practices

- **Make guards fail closed**: A hook that throws or hits the host timeout gets skipped, so the guard lets the call through. Return a denial from `.catch()`, which Claude Code calls when the hook throws or times out. Still race any pending operation against your own deadline, since time spent inside a `$` call (other than `$.clock.sleep`) doesn't count toward the host timeout, and the `.catch()` handler itself gets only one second. Use `$.clock.sleep` for that, for example a five-second wait mapped to `{ deny: "Guard deadline exceeded" }` for `tool.call`, comfortably inside the host's 10-second deadline. Test success, rejection, and a never-settling operation. No internal timer survives a crashed or unloaded mod runtime, so enforce invariants that must survive that with an external permission rule, managed hook, sandbox, or OS boundary.
- **Write deny text as an instruction**: Claude reads it as the tool's result, so tell it what to do instead.
- **Keep waiting inside `$` calls**: A hook gets 10 seconds of its own running time. Waiting on `next()` or a `$` call like `$.ui.ask` doesn't count. Awaiting your own promises does, and so does `$.clock.sleep`.
- **Choose storage by how long a value has to last**: A module variable is lost on every reload. `$.state` lasts the session, and writing to it redraws whatever depends on it. `$.store` persists across sessions and is shared by all of them.
- **Reload `$.state` after `/clear`**: `/clear`, `/resume`, and `/branch` (the commands that empty, reopen, or fork a conversation) reset it, and `session.start` doesn't fire again. Copy saved values back from `$.store` in a `classic.SessionStart` hook matched on `{ source: ['clear', 'resume', 'fork'] }`, since that event also fires at startup and after compaction. Where the built-in guard loads, that hook never runs for a mod you installed yourself.
- **Redraw explicitly for everything else**: When something other than `$.state` changes what should be on screen, like a module variable or a value from `$.store`, call `$.ui.invalidate('ui.render')`, give every control a `key`, and check `e.surface`, because the terminal, the desktop app, and the VS Code extension don't all draw the same elements.
- **Open panes only when the user asks**: A pane your mod opens on its own only appears in a terminal at least 144 columns wide (110 once the user has opened that pane themselves). Anywhere narrower, it waits. Use `$.ui.toast` (a brief on-screen notification) to announce things instead.

## Anti-patterns

- **Code the validator rejects**: Aliasing or destructuring `$`, non-literal event names, two `session.start` hooks with no matcher, and dynamic `import()`.
- **Reaching for the usual JavaScript tools**: `setTimeout`, `fetch`, and the Node APIs don't exist in a mod. Use `$.clock`, `$.http`, `$.fs`, and `$.process`.
- **Editing the installed copy**: It's cached by version. Develop against `--plugin-dir`.
- **Treating a regular-expression guard as security**: A pattern written for `--force` misses `git push -f`. See [The Enforcement Ladder](the-enforcement-ladder.md) for ways to enforce a rule more reliably.
- **Assuming deny rules restrict the mod itself**: They don't. See [Security and governance](#security-and-governance).
- **Busy loops**: They crash the shared worker thread that runs installed mods, and repeated crashes unload _all_ of them.
- **Breaking the prompt cache on every request**: Since v2.1.321, a changed system-prompt section or tool description only reaches a running conversation when your hook returns `breakPromptCache: true`. Each time it does, the [prompt cache](caching-and-cost.md) (the provider's cache of a conversation prefix it has already processed, which makes resending that prefix much cheaper) starts over, so that turn pays full price. Return it on every request and you pay full price. Every. Single. Time.

## Advanced levers

- `turn.step` to route individual requests to another model, or to log cache hits.
- `$.tool.register` to give Claude a new tool.
- `$.model.complete` for a model call of your own, with no conversation history.
- `$.model.fork` to ask a question over the current conversation, mostly served from cache. Handy for writing a handoff brief.
- Timers (`$.clock.every`), plus `$.prompt.submit` to start a turn from background work.
- `$.session.send` to message another session.
- `session.append` to rewrite conversation rows before they're stored, for redaction, say.
- `Raster` and `$.ui.blit` for grids and animation in the terminal.
- Policy mods: `plugin.register` to refuse other mods, plus hooks on `$` methods to audit them.

## Learn from real code

Start with the built-in mods (`diff`, `agents-md`, `sec-default`, `telemetry`) in [`anthropics/claude-code/mods`](https://github.com/anthropics/claude-code/tree/main/mods). Then try Anthropic's samples in [`anthropics/claude-code-playground`](https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods): token-weather, blast-radius, and replay-theater.

From the community, there's [OneWave's eleven example mods](https://github.com/OneWave-AI/claude-code-mods), and [paddo's ccseats write-up](https://paddo.dev/blog/claude-code-mods) on real-world gotchas.

Treat every mod, including your own, as code with the keys to everything.

Next, [Packaging and Publishing Plugins](packaging-plugins.md) turns the workshop tool that has earned it into something another repository can install.
