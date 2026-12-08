---
title: Agent-Ready Development Environments
description: 'Make a repository tell a fresh agent how to start, check, and stop its environment, with standard commands, a readable manifest, and a doctor command.'
---

A fresh agent in a fresh checkout has to guess. Which command starts the app? What URL does it answer on? Where does local data live? Is the environment healthy? Each guess is a place to go wrong.

Four small things remove the guessing: the same command names everywhere, a file a program can read, a command that explains what is wrong, and provisioning you can run twice. All of it is a convention you define, not a standard. The examples use Narrowleaf's `workshop-a` checkout; on another stack, keep the shape.

## One command for each job

An agent should not read `package.json` to learn how to start, test, or stop the app. Give every repository the same package scripts.

| Job                             | Command                          | In the scaffold? |
| ------------------------------- | -------------------------------- | ---------------- |
| Make a fresh checkout runnable  | `pnpm run environment:provision` | An addition      |
| Run the app                     | `pnpm run dev`                   | Yes              |
| Test                            | `pnpm test`                      | Yes              |
| Check types                     | `pnpm run typecheck`             | Yes              |
| Explain what is wrong           | `pnpm run environment:doctor`    | An addition      |
| Stop what this checkout started | `pnpm run environment:stop`      | An addition      |

The three additions carry the `environment:` prefix on purpose. `pnpm setup` and `pnpm doctor` are [pnpm](https://pnpm.io/)'s own built-in commands, so a script named `setup` or `doctor` is shadowed the moment someone leaves out `run`. Always write the `pnpm run <name>` form.

## Describe the environment in a file a program can read

Provisioning already knows the checkout's root, branch, URL, and state folder. It writes them to `.scratch/environment.json`, which Git never tracks because every value in it belongs to one checkout.

```json
{
  "identifier": "narrowleaf-workshop-a",
  "root": "<absolute path of the checkout>",
  "branch": "workshop-a",
  "baseRevision": "<commit where the branch left main>",
  "services": { "web": "https://workshop-a.narrowleaf.localhost" },
  "stateDirectory": ".wrangler/state",
  "scratchDirectory": ".scratch",
  "commands": {
    "dev": "pnpm run dev",
    "test": "pnpm test",
    "doctor": "pnpm run environment:doctor",
    "stop": "pnpm run environment:stop"
  }
}
```

The script gets `root` from `git rev-parse --show-toplevel`, the branch from `git branch --show-current`, and the revision from [`git merge-base origin/main HEAD`](https://git-scm.com/docs/git-merge-base). The identifier is the [worktree identifier](worktrees.md#make-a-fresh-checkout-runnable): the repository name, a hyphen, and the sanitized branch name. On a detached HEAD, `git branch --show-current` prints nothing. Have the script exit non-zero there without writing a manifest, or every detached checkout shares the identifier `narrowleaf-`.

> [!NOTE] Cloudflare-specific: the state directory
> `.wrangler/state` is where simulated binding data lives, inside the checkout. The general idea is a manifest key for wherever your app keeps local data, such as a database file or name on a hosted Node.js server.

## Health checks and a doctor command

A **health check** answers "is it ready?" with a yes or no: the `web` URL answers with a success status. [`curl`](https://curl.se/) does it with `curl --fail --silent --max-time 5 --output /dev/null <url>`, and its exit status is the answer. Poll it until it passes instead of sleeping and hoping.

A **doctor** command answers "why not?". It runs every check, prints one line each, and exits non-zero if any failed. The checks a fresh agent trips on:

- the [Node.js](https://nodejs.org/) version against the one the repository pins (the course uses Node.js 24), and whether `pnpm` is on the path
- whether `node_modules` exists
- whether `.dev.vars` exists, since Git ignores it, and which key names from the committed `.dev.vars.example` it lacks
- whether a credential the deploy needs is present, never its value
- whether a port is held and by which process, using `lsof -nP -iTCP:<port> -sTCP:LISTEN`; the [inspector port](portless.md#the-inspector-port-is-separate) is the usual one

```text
ok    Node.js 24
ok    node_modules present
fail  .dev.vars is missing. Copy .dev.vars.example and fill it in.
fail  inspector port 14312 is held by process 41872 (node). Stop it or pick another.
```

Each failure line names the fix. Never print a secret: the output lands in the agent's context.

> [!NOTE] Cloudflare-specific: `.dev.vars`
> [Wrangler](https://developers.cloudflare.com/workers/configuration/secrets/) loads local secrets from `.dev.vars`. The general idea is a Git-ignored local settings file. On a hosted Node.js server that is usually `.env`, and the doctor checks it the same way.

## Provisioning and teardown you can run twice

Provisioning is a short script that a [Worktrunk start hook](worktrunk.md#set-up-and-tear-down-with-hooks) can call. It installs dependencies, creates `.scratch`, [provisions what Git ignores](worktrunk.md#provision-what-git-ignores), and writes the manifest, following [Make a fresh checkout runnable](worktrees.md#make-a-fresh-checkout-runnable).

Make each step safe to repeat. Install with `pnpm install --frozen-lockfile`. Create `.scratch` with `mkdir -p`. Copy `.dev.vars.example` to `.dev.vars` only when `.dev.vars` is missing, so a rerun never overwrites a value you edited. Write the manifest last. A missing manifest then means provisioning did not finish.

| Step                                 | What you should see                                 |
| ------------------------------------ | --------------------------------------------------- |
| Run `pnpm run environment:provision` | A manifest, and one line of output per service      |
| Run it again                         | The same manifest, no errors, `.dev.vars` untouched |
| Delete the manifest and run it again | It comes back with the same contents                |

Teardown follows the same rule. `pnpm run environment:stop` exits successfully when nothing is running, so a `pre-remove` hook that calls it doesn't block removing an idle checkout. If the stop itself fails, the hook fails and the removal stops, which is right: something is still running.

The last line provisioning prints is your service discovery: `web` and its URL, where the agent will read it. [Let an agent find the URL](portless.md#let-an-agent-find-the-url) covers what Portless offers beyond that. The provisioner, the doctor, and that line are the small versions in [Build the small ones first](tools-you-might-build.md#build-the-small-ones-first).

## Own the processes you start

The expensive failure is a forgotten server still holding a port. The script that starts a process records its process ID in a file under `.scratch`, and the stop script signals exactly those processes with `kill`.

Stop by ownership, never by name. A pattern like `pkill node` also stops the other checkout's server. Before signalling a recorded process, confirm it is still this checkout's, because the operating system reuses process IDs. `lsof -a -p <pid> -d cwd` prints the working directory, which must equal `root` or start with `root/`, slash included, because `/work/narrowleaf-a2` starts with `/work/narrowleaf-a` and is another checkout. A recycled ID can also land on a shell opened in this checkout, so check that `ps -o command= -p <pid>` prints the command you started before you signal it. [Stop processes and cancel jobs](resource-lifecycle.md#stop-processes-and-cancel-jobs) covers the general case.

After a session ends, run the doctor. A port this checkout uses that something still holds, with no record of who started it, is an orphan. Report it and let a person decide whether to kill it.

## Put the operating rules in AGENTS.md

The commands live in `package.json`. The rules for using them live in the instruction file: [`AGENTS.md`](https://agents.md/) for [Codex](https://learn.chatgpt.com/docs/codex/cli) and many other agents, `CLAUDE.md` for [Claude Code](https://code.claude.com/docs/en/memory). Claude Code falls back to `AGENTS.md` only when it finds no `CLAUDE.md`, and [User and Project Instructions](user-and-project-instructions.md) covers keeping both. Six lines are enough:

```markdown
- Provision once per checkout: `pnpm run environment:provision`.
- Read `.scratch/environment.json` for the URL, state folder, and commands.
- Run `pnpm run environment:doctor` before reporting an environment failure.
- Stop only what this checkout started: `pnpm run environment:stop`.
- Never stop a process by name, and never raise a timeout to pass.
- Write logs, screenshots, and test output under `.scratch`.
```

[A starter file for Narrowleaf](user-and-project-instructions.md#a-starter-file-for-narrowleaf) holds the facts an agent cannot guess. An instruction file is a request, so anything that must never happen belongs in a hook or a permission.

![Four cards joined by arrows. Provision, run with pnpm run environment:provision, writes the manifest last. The manifest at .scratch/environment.json holds the URL, state folder and commands, and is the one red card. A fresh agent reads the manifest. It then runs the doctor, pnpm run environment:doctor, which prints one line per check, before reporting an environment failure.](assets/agent-ready-development-environments-four-commands.svg)

## Package it as a starter

When a second repository needs the same conventions, stop copying them. A GitHub [template repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template) can hold the scripts, the manifest writer, the doctor, the `.gitignore` lines, the Worktrunk hooks, and the `AGENTS.md`. A repository made from it starts with a single commit, not the template's history, so later improvements do not merge back. Treat it as a starting point.

A [plugin](packaging-plugins.md) suits the other half: the skills and agents that teach an agent to use these commands. Try either in a clean project first.
