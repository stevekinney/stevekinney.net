---
title: The Stack and the First Route
description: "Choose the stack against Alex's journey, scaffold React Router 8 on Cloudflare Workers, read the five files that matter, and prove it with a route and a test."
---

Ask an agent to "build Narrowleaf" with no stack and you get one, chosen from whatever it saw most often, plus a guide that was right two major versions ago. The wrong choice shows up late: at the reload, the second user, the deploy.

So we choose against the journey, not a feature list. Alex adds a task, reloads, completes it, privately, at a live URL. Each choice earns its place against that sentence and names the evidence that would change it.

## What we chose and what would change our mind

| Choice                                                                                                                                                                                                       | Why                                                     | We would switch if                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ----------------------------------------------------- |
| [TypeScript](https://www.typescriptlang.org/)                                                                                                                                                                | Catches a wrong binding name before a deploy does.      | The scaffold cannot typecheck on workshop machines.   |
| [React Router](https://reactrouter.com/) 8, framework mode                                                                                                                                                   | Loaders read and actions write.                         | A needed route cannot be a loader and an action.      |
| [Vite](https://vite.dev/)                                                                                                                                                                                    | The framework and the Cloudflare plugin run through it. | Never alone; it comes with the framework.             |
| [Tailwind CSS](https://tailwindcss.com/) with [shadcn/ui](https://ui.shadcn.com/) on [Base UI](https://base-ui.com/)                                                                                         | Primitives an agent reuses instead of inventing markup. | Generated components fail keyboard and focus checks.  |
| [Cloudflare Workers](https://developers.cloudflare.com/workers/), [Wrangler](https://developers.cloudflare.com/workers/wrangler/), [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) | One deploy target, simulated locally.                   | The private journey fails live in a reproducible way. |
| [Vitest](https://vitest.dev/)                                                                                                                                                                                | Fast checks, including inside the Workers runtime.      | A check we need cannot run in it.                     |
| [Playwright](https://playwright.dev/)                                                                                                                                                                        | The honest check for reload and keyboard completion.    | Browser checks stay flaky with isolated state.        |
| [pnpm](https://pnpm.io/) and [Node.js](https://nodejs.org/) 24                                                                                                                                               | One package manager and runtime.                        | Install fails on a workshop machine.                  |

## Scaffold the app

If the repository already exists, skip down to [the version that scaffolds into it](#if-the-repository-already-exists). Otherwise, one command creates the project and its folder:

```sh
pnpm create cloudflare@latest narrowleaf --framework=react-router --git --no-deploy
```

`--git` makes the folder a Git repository with a first commit. `--no-deploy` skips the offer to deploy, which we don't want until [the first release](cloudflare-wrangler.md). That leaves one question, from React Router's own installer: "Include the React Router agent skill?" Say yes.

It creates a `narrowleaf` folder with the routes under `app/`, a Worker entry point in `workers/app.ts`, `wrangler.jsonc`, `vite.config.ts`, and Tailwind already wired in. Change into it with `cd narrowleaf`. Every command from here on runs inside that folder. Then run `pnpm dev` and open the URL it prints.

Saying yes adds `.agents/skills/react-router/`, a React Router skill for coding agents. It tells an agent to identify the project's React Router mode before applying any pattern, then read the installed docs. A model remembers a blend of React Router versions, so instructions in the repository beat a prompt you have to remember. That folder isn't `.claude/skills/`, where the project skills we write later go, so ask a fresh session which skills it can see. If the React Router one isn't listed, point to its `SKILL.md` from `CLAUDE.md`.

The first branch takes the name of your Git default, or `main` if you never set one. The rest of the course says `main`, so if `git branch --show-current` prints something else, run `git branch -M main`. Later steps fetch from a remote, push tags, and open pull requests, so give the repository a private home on GitHub now. With the [GitHub CLI](https://cli.github.com/):

```sh
gh repo create narrowleaf --private --source=. --remote=origin --push
```

Without it, create an empty private repository on GitHub, then run `git remote add origin <its URL>` and `git push -u origin main`.

Now do what the last lesson was waiting for. Write [the starter `CLAUDE.md`](user-and-project-instructions.md#a-starter-file-for-narrowleaf), add [`CLAUDE.local.md` to `.gitignore`](user-and-project-instructions.md#keep-personal-instructions-out-of-the-shared-file), and commit both.

> [!NOTE] Cloudflare-specific: the scaffold command
> On a hosted Node.js server you would start from React Router's own template and get a Node entry point where this one has a Worker.

### If the repository already exists

Run the same command from inside the repository, with `.` where the name was:

```sh
pnpm create cloudflare@latest . --framework=react-router --git --no-deploy
```

The files land in the folder you're in, and `--git` adds the scaffold as a commit on the branch you have checked out. There's no folder to change into. Three things work differently:

- **The name**: The Worker and the package take the folder's name. The rest of the course says `narrowleaf`, so name the folder that, or expect your own name wherever a later step prints it.
- **What can already be there**: The `.git` folder, a README, a license, and a `.gitignore`. In a dry run, a `CLAUDE.md` in the folder was enough for the installer to refuse and ask for a different name. If yours is already written, move it out, scaffold, and move it back.
- **What gets replaced**: With a README or a `.gitignore` in the way, React Router's installer won't overwrite them on its own. Commit what you have, then add `-- --overwrite` to the end of the command. The template's README and `.gitignore` replace yours, and `git show HEAD -- README.md .gitignore` shows what changed.

Everything else above still applies: say yes to the React Router skill, run `pnpm dev`, check the branch name, and write the starter `CLAUDE.md`. If you cloned the repository from GitHub, it already has a remote, so `git push` takes the place of `gh repo create`.

## Read the five files that matter

Read only these five. Each is where an agent goes wrong.

Before you ask for any change, ask the agent two questions: how do I add a route in this project, and where do I read a binding? Then hold its answers against the last column. A session started now has read your `CLAUDE.md`, so they should match it. In a dry run on the bare scaffold, before any instruction file existed, the agent got both right from the code alone. Those two lines of `CLAUDE.md` are insurance against an older guide, not a correction. Asking first is the opening move in [Practical Tips from Claude Code's Creator](practical-tips-from-claude-codes-creator.md#ask-before-you-edit).

| File                         | What it decides                                                      | The mistake an agent makes                                                                      |
| ---------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `app/routes.ts`              | Which URLs exist                                                     | Adds a file under `app/routes/` and expects a route. Nothing is routed until it is listed here. |
| `workers/app.ts`             | What happens to a request before React Router sees it                | Follows an older guide and passes a plain object as context, which React Router 8 dropped.      |
| `wrangler.jsonc`             | The Worker's name, entry, plain variables and bindings               | Puts a secret in `vars`, or adds a binding and forgets to regenerate the types.                 |
| `.gitignore` and `.dev.vars` | Which local settings stay off the remote                             | Writes a real secret into a tracked file because it was the one the agent could see.            |
| `vite.config.ts`             | What starts the local Worker, and where the local bindings come from | Re-adds React Router's old Cloudflare dev proxy, removed in version 8 in favor of the plugin.   |

The route map is one line, and it is the whole routing table:

```ts
export default [index('routes/home.tsx')] satisfies RouteConfig;
```

The entry point's `fetch` handler returns `requestHandler(request)` and nothing else. `wrangler.jsonc` declares one plain variable, `VALUE_FROM_CLOUDFLARE`; variables are visible in the file, so they are for settings, not secrets. Local secrets go in `.dev.vars` beside it, which the scaffold's `.gitignore` already ignores along with `.wrangler`, and `wrangler secret put <KEY>` sets them for the deployed Worker. In `vite.config.ts` the Cloudflare plugin comes first, then Tailwind, then React Router.

> [!NOTE] Cloudflare-specific: Wrangler configuration, `.dev.vars`, the Vite plugin
> The general idea is a checked-in file that names the runtime and an ignored file for local secrets. On a hosted Node.js server that is a `.env` file, your platform's secret store, and a `node` process.

## Bindings and the local simulator

A **binding** is a named capability the platform hands your code: a variable, a secret, a database. In this scaffold, server code reads them by importing `env` from `cloudflare:workers`:

```ts
import { env } from 'cloudflare:workers';

export function loader() {
  return { message: env.VALUE_FROM_CLOUDFLARE };
}
```

Nothing is passed through a context argument, and that is the trap. Cloudflare's own React Router guide, and most model training data, show `context.cloudflare.env`, with an entry point that builds `{ cloudflare: { env, ctx } }`. React Router 8 removed that plain-object form: its context is always a `RouterContextProvider`. If an agent produces it, point it at this loader. For a typed context later, such as the signed-in owner, React Router's middleware documentation shows `createContext`.

Locally, Wrangler and the Cloudflare Vite plugin use Miniflare and a local `workerd` process, so bindings exist on your machine and start empty. Their state is written to `.wrangler/state`, which is ignored; delete it to reset. Each checkout has its own folder unless you point two at one path, which matters for [worktrees](worktrees.md) later.

`wrangler types` reads `wrangler.jsonc` and writes `worker-configuration.d.ts`, the `Env` type. The scaffold runs it on `postinstall` and in `pnpm run typecheck`, so a binding name missing from the configuration is a compile error instead of a 500.

![A flow from configuration to code, left to right. wrangler.jsonc declares the bindings and feeds Miniflare, which Wrangler and the Vite plugin use and which starts empty. Miniflare feeds the React Router loader, which imports env from cloudflare:workers. Beneath, wrangler types writes the Env type, Miniflare state lives in .wrangler/state, and the Worker entry point returns requestHandler(request). A crossed-out band marks context.cloudflare.env, removed in React Router 8.](assets/narrowleaf-stack-binding-path.svg)

> [!NOTE] Cloudflare-specific: bindings and Miniflare
> The general idea is that code asks the platform for a capability by name and a local stand-in answers in development. On a hosted Node.js server the same value is an environment variable or connection string, and the stand-in is a local database.

## Cloudflare or a hosted Node server

|          | Cloudflare Workers                                                                | Hosted Node.js server                                 |
| -------- | --------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Strength | No server to run, and Miniflare simulates the platform locally                    | Ordinary Node.js APIs and any database                |
| Cost     | The Workers runtime is not Node.js, so some libraries need compatibility settings | You operate the process, its scaling and its database |

If you pick a hosted Node server, three things change: bindings become environment variables and a database URL, the local simulator becomes a local database, and the deploy command changes. Nothing else does. Tickets, checks, review, worktrees and evidence are about the journey, not the host. [How Cloudflare Workers Run Your Code](cloudflare-workers.md) covers the runtime and [Cloudflare Wrangler](cloudflare-wrangler.md) covers deployment.

## Add the interface kit

Tailwind CSS is already wired. [shadcn/ui](https://ui.shadcn.com/docs/cli) adds components you own, built on Base UI. Its initializer stopped on the scaffold with "Could not find valid path aliases." The scaffold keeps its `~/*` alias in `tsconfig.cloudflare.json`, and shadcn reads the root `tsconfig.json`. Add the alias there, under `compilerOptions`:

```json
"paths": { "~/*": ["./app/*"] }
```

Then run it with every choice given as a flag, so nothing waits on a prompt:

```sh
pnpm dlx shadcn@latest init -t react-router -b base -p nova -y --no-monorepo
```

It wrote `components.json`, `app/components/ui/button.tsx` and `app/lib/utils.ts`, and updated `app/app.css`. The trap is in `package.json`: it added `@base-ui/react`, `shadcn`, a Geist font package and several others with caret ranges, including [`cn`](https://github.com/shadcn-ui/cn), shadcn's own class-name helper, which the generated button imports. Read what it added before you trust it, then pin exact versions: delete the `^` from each line it added and run `pnpm install`.

## Prove the setup

Two proofs, and neither is the application. First, start `pnpm dev`, open the URL it prints, and find "Hello from Cloudflare" on the page. A loader read that text from a binding.

For the second, add Vitest and a script:

```sh
pnpm add -D vitest
```

Add `"test": "vitest run"` to `scripts` and write one small test of a pure function. When I ran `pnpm test`, it failed before reaching the test with `Startup Error ... module is not defined`, because Vitest had loaded the scaffold's `vite.config.ts`, which starts the Cloudflare Worker. Give Vitest its own `vitest.config.ts`.

The trap is a green test that never touched the runtime you deploy to. Cloudflare's Vitest integration runs tests inside the Workers runtime:

```sh
pnpm add -D @cloudflare/vitest-plugin
```

```ts
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  test: { include: ['app/**/*.test.ts'] },
});
```

Now add a second test that imports `env` from `cloudflare:workers` and reads `VALUE_FROM_CLOUDFLARE`.

| Command              | You should see                                 |
| -------------------- | ---------------------------------------------- |
| `pnpm test`          | Two test files passed, one reading the binding |
| `pnpm run typecheck` | Exit code 0                                    |

> [!NOTE] Cloudflare-specific: the Vitest plugin
> The general idea is to test in the runtime you deploy to. On a hosted Node.js server plain Vitest already does.

These proofs show that the route renders and the tools agree about types. They do not show that anything is stored, anyone is signed in, or anything is deployed.

`pnpm test` exists now, so take "once the stack step has added it" off its line in `CLAUDE.md`. Then commit what this step added and push it with `git push origin main`. Do the same after every step that adds files. Later steps start fresh sessions and new worktrees from `origin/main`, and work that was never pushed isn't there for them. Pushing a tag doesn't move `main`. Once [branch protection](github-actions-for-agents.md#prove-the-revision-you-will-merge) is on, the same work lands through a pull request instead.

## Agree on the architecture

The table above settles the tools. It doesn't settle how Narrowleaf uses them: where a task is kept, how the server knows a request is Alex's, which route reads and which one writes. Skip this and the agent working the first ticket makes each of those calls mid-build, one at a time, and you find out which ones it made by reading the diff.

So before any feature code, I have the agent interview me about the architecture until we agree, and then write down what we agreed. The habit is Boris Cherny's [plan before code](practical-tips-from-claude-codes-creator.md#plan-first-then-let-it-check-its-own-work): nothing gets edited until I've approved the plan. The shape comes from Matt Pocock's [grill-me skill](https://github.com/mattpocock/skills), where the agent keeps asking until every branch of the design is resolved. Left alone, though, a grilling agent asks about things it could have read, and asks questions whose answers depend on ones I haven't given yet. Four rules fix that:

- **Read before asking**: The agent reads the repository first and says what it already settles. What's in `wrangler.jsonc` is a fact, not a question for you.
- **Recommend an answer**: Every question carries a recommended answer and the reason, so agreeing takes one word and your attention goes to the ones you'd change.
- **Hold back what depends on an open answer**: How a test gets a fresh copy of the store depends on what the store is. Asked early, it makes you guess.
- **Biggest first, four at a time**: The question that constrains the rest goes first, because its answer reshapes the others.

It stops when no remaining question could change what gets built, plays the decisions back as one list, and edits nothing until you confirm.

### Where the task store lives

That first question is almost always this one. The first release has to prove three things: a task survives a reload, each owner sees only their own rows, and a test can get a disposable copy of the store. Cloudflare gives you two serious ways to do that, and [D1 and Durable Objects](durable-objects-and-d1.md) goes deeper.

**D1** is one managed SQLite database with SQL migrations, the closest thing here to the database you would use on any other host. Isolation is a rule in every query: filter by the owner from the verified session.

A **SQLite-backed Durable Object** per owner gives each person a small database of their own and one single-threaded place to coordinate writes. Isolation becomes structural: a request for Sam reaches Sam's object, so no query can return Alex's rows. The price is that it is Cloudflare-specific and a question across all owners gets harder.

![Two options for storing tasks side by side. Option A is one D1 database: Alex and Sam both pass through a filter by owner into a single database that holds both people's rows. Option B is a SQLite Durable Object per owner: Alex reaches Alex's object and Sam reaches Sam's object, each holding only its owner's rows. Below each is its isolation rule and a note on how it compares.](assets/narrowleaf-stack-task-store-options.svg)

| The first release must prove    | One database                                                    | One Durable Object per owner                              |
| ------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------- |
| Survives reload                 | Rows persist in the database                                    | Rows persist in the owner's object                        |
| Each owner sees only their rows | Every query filters by owner, and the isolation check proves it | The owner picks the object, so there is nothing to filter |
| A disposable copy for tests     | A fresh local database per run                                  | A fresh local state per run                               |

The agent can recommend one, but the choice is yours. [Pick the owner of the data](durable-objects-and-d1.md#pick-the-owner-of-the-data) walks through the workshop choice and its trade-offs. Read it before the interview, so you know why you're agreeing or why you're not. Whichever you pick, know what would reopen it. For an object per owner, that might be a need to query across owners. For D1, it might be a migration you cannot rehearse on a copy.

> [!NOTE] Cloudflare-specific: D1 and Durable Objects
> The general idea is one shared database filtered by owner, or a separate unit of state per owner. On a hosted Node.js server the first is Postgres or SQLite behind a database URL, and the second is rare.

### Run the interview

Open a fresh session in the repository. The agent can't see this page or the product requirements, so the prompt opens with a brief: only the parts of [the requirements](narrowleaf-product-requirements.md) and [the first release](narrowleaf-steel-thread.md) that the architecture depends on. I'd rather paste a dozen lines I chose than hand it the URL of the whole product, because every later slice it reads is something it might try to design for now.

```text
The brief: Narrowleaf is a personal Getting Things Done task app. Its first
release is one journey: Alex adds "Organize a meetup" to the Inbox, reloads,
and completes it. It ships in three checkpoints. local-list: the Inbox works,
tasks live in the page, and Alex is a seeded development user the server
resolves, with no sign-in screen. persistent-list: exactly one row survives a
reload, proven by a check that fails against an in-memory variant.
private-list: real sign-in at a live URL, and Sam, a second user, cannot see
or change Alex's tasks even with a valid task ID. Next, an upgrade gives
existing tasks an Inbox state without losing their IDs or completion. Later
slices add projects and follow-ups that are queried with the Inbox, and a task
is one record everywhere it appears. Email sign-in and integrations come
later. Shared lists and automatic prioritization are left out.

Agree a basic architecture with me before any code. First read CLAUDE.md,
package.json, wrangler.jsonc, workers/app.ts, app/routes.ts, vitest.config.ts
and the React Router skill in .agents/skills, and tell me what they already
settle. The stack is settled: what package.json holds, plus Playwright, which
comes later. Reopen a choice only with evidence for its own switch condition:
the scaffold cannot typecheck, a route cannot be a loader and an action,
generated components fail keyboard and focus checks, the private journey
fails live in a reproducible way, a check cannot run in the Workers runtime
under Vitest, browser checks stay flaky with isolated state, or install fails.

Then question me in rounds: at most four numbered questions a round, the one
that constrains the rest most first, each with your recommended answer and
why. Hold back any question that depends on one still open. Cover at least:
where the task store lives, how a request finds its owner before sign-in
exists and after, where the Inbox reads and writes (its loader and action),
what the first release deliberately does not build, and how a test gets a
disposable copy of the store. If I answer "you decide", that is not my
decision: keep it as your recommendation, marked unconfirmed, in the playback
and in the note. A blanket "confirmed" does not clear the mark; only my
naming that decision does.

Stop when no remaining question could change what gets built. Play every
decision back as one list and wait for my confirmation. Edit nothing until I
confirm. Then write docs/architecture-decisions.md: one "## " heading per
decision, phrased as a sentence, then the lines Date, Commit (the output of
git rev-parse HEAD), Current choice, Evidence (the file, requirement or answer
that settled it), Where it applies, and Reopen when. Do not commit it. Then
make an artifact that shows the same decisions. If you cannot publish one from
this session, say so and stop. Do not write a substitute file.
```

It's a long prompt, and two parts carry most of the weight. The stack paragraph lists each choice's switch condition from the table at the top of this page, because the agent can't see the table. Without them, it will cheerfully reopen a choice you made an hour ago. The five topics are a floor, not a script. The agent should find questions of its own, and it should still raise all five even when it thinks the answer is obvious.

Answer by number: "1 yes, 2 yes, 3 no, because ..." When you disagree, say what you want and why, then read the next round. A question that depended on that answer should come back changed, not as if you'd agreed.

> [!WARNING] "You decide" is not a decision
> Say it to every question and you get a document of the agent's guesses that looks like your decisions. If you truly have no opinion on one, say so for that one. The prompt keeps it marked unconfirmed in the playback and in the note, so it stays visible as a call nobody has made yet.

Later lessons build on [a SQLite-backed Durable Object per owner](durable-objects-and-d1.md#pick-the-owner-of-the-data), [one server-side owner resolver that reads a local-only setting](seeded-development-user.md#resolve-the-identity-on-the-server), and [passkey sign-in](sign-in-and-authorization.md#enroll-a-passkey). In the reference build the application class is `User`. The Worker still exports it as `OwnerStore` and Wrangler binds it as `OWNER_STORE`, keeping existing objects addressable. In rehearsal, the agent recommended building password sign-in by hand until I asked for passkeys. If it goes that way in your interview, say which sign-in method the first release uses.

When the playback comes, read it as a list of things you're about to sign. It should cover all five topics; if one is missing, ask for it. Before you confirm, `git status --short` should print nothing, because so far the agent has only read and asked.

### Keep the decisions

Once you confirm, the agent writes `docs/architecture-decisions.md`. Each decision gets a heading that states it as a sentence, then the fields of a [decision record](where-state-lives.md#write-a-decision-record), minus "What changed my mind," because nothing has changed it yet. Here's a prepared example of one entry, not the output of a run:

```markdown
## Each person's tasks live in their own SQLite Durable Object

- Date: <the day you decided>
- Commit: <the output of git rev-parse HEAD>
- Current choice: One SQLite-backed Durable Object per person. The server resolves the owner before handing the Inbox route a reference to that person's object.
- Evidence: The Inbox only queries one person's tasks. Sam's object has no Alex rows, and a later update can notify the same person's open Inbox.
- Where it applies: `wrangler.jsonc`, the owner resolver, the Inbox loader and action, and the store each test creates.
- Reopen when: A feature needs queries across people, or a per-owner migration can't be rehearsed on a populated copy.
```

Run `git rev-parse HEAD` yourself and check that the `Commit` lines match. Read the note, then commit it and push it. Keep it: when we start the vault, it becomes the first decision record, and the vault version adds the field the note left out.

Ask for a [Claude Code artifact](https://code.claude.com/docs/en/artifacts) in plain language. It's a page with the same decisions and starts private to you until you share it. To publish from the terminal, use an interactive session signed in to Claude with a supported paid plan. Artifact publishing is off by default in headless `claude -p` runs, the Agent SDK, and the GitHub Action. Keep the repository note as the record either way.

Next comes [the design language](design-language-and-prototype.md): tokens and four small components on this scaffold, before any screen.
