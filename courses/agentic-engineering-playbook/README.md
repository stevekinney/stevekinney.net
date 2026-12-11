---
title: Agentic Engineering Playbook
description: 'Build and ship Narrowleaf with coding agents. Learn to scope work, review designs, run tasks in parallel, and prove what reached production.'
date: '2026-10-04'
---

You ask an agent to build one screen. It comes back with three new abstractions, a button you wouldn't click, and a green check you can't explain. Start a second agent and now both dev servers want the same port. How do you get from there to an app you'd trust with your own work?

Narrowleaf is the app we'll build to find out. It's a personal task app: you get whatever has your attention out of your head and into an Inbox, decide later what each thing means, and work from a list of what you can do now. The [Narrowleaf prototype](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw) draws the whole thing, screen by screen, and the board above the first numbered one is a [working version](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw#play-257a12b88f7c), drawn in the Narrowleaf theme, that you can click around in before we start. It matches the screens the real app already has (the Inbox with its To do and Done views, Profile, sign-in and the error pages) and then shows what the full product adds on top. It keeps everything in memory, so a reload starts it over, and Esc takes you back to the boards.

We're going to build it from an empty checkout to a private Inbox people can use. Alex adds "Organize a meetup," reloads, and completes it. We'll do that first with a seeded local user, then with real sign-in at the production URL. That one journey is the first release, and we'll call it the **steel thread**: the smallest journey that reaches the running system. You create each checkpoint tag in your workshop repository: `local-list` and `persistent-list` at step 12, where we work the queue, and `private-list`, the release itself, at step 19. Once that works, we'll build the system for changing it safely, queue the rest of the product in Linear, and take the first upgrade through that system. The upgrade adds an empty next-action table and proves that the existing Inbox and Done rows survive. The Clarify exercise uses that table in the next slice. We tag it `first-upgrade` at step 23.

A to-do list is the demo every tool gets right. The trouble starts after it: state that has to survive a reload, a second user, a real deployment, two agents on one laptop, and a change to data that already exists. Each step of the workshop meets one of those early, while it's still cheap.

In 1994, David Allen drew 19 pages of screens for his "ultimate GTD app," and in 2019 he [shared them](https://gettingthingsdone.com/2019/07/david-allen-on-the-best-software-for-gtd/) in case someone could build it. His book, [_Getting Things Done_](https://link.amazon/B07D3f7IV), lays out [a method](https://gettingthingsdone.com/what-is-gtd/) for getting commitments out of your head, deciding what they mean, and reviewing what needs your attention. Those sketches are the starting point for Narrowleaf. You don't have to squint at them: [Narrowleaf Product Requirements](narrowleaf-product-requirements.md) is the short version, with wireframes.

We'll use [Claude Code](https://code.claude.com/docs/en/overview) as the default **harness**—the program wrapped around the model that gives it tools, permissions, and context. **Context** is everything the model can see when it decides its next step: your messages, its instructions, and every file or command output so far. I'll call out where OpenAI's [Codex](https://learn.chatgpt.com/docs/codex/cli), another harness, does things differently. The tools are converging fast—Codex has its own instruction files, hooks, and subagents—so most of what you learn here carries over to whatever you use.

## The project stack

We'll build Narrowleaf in TypeScript with [React Router 8 in Framework Mode](https://reactrouter.com/start/modes), style it with [Tailwind CSS](https://tailwindcss.com/) and [shadcn/ui](https://ui.shadcn.com/) components built on [Base UI](https://base-ui.com/), use [pnpm](https://pnpm.io/) for packages, and run the app on [Cloudflare Workers](https://developers.cloudflare.com/workers/).

Cloudflare is where we deploy, not what the course is about. Wherever a step depends on it, I'll say so in a callout and name the general idea, so you can follow along on another host.

- Use [Worktrunk](https://worktrunk.dev/) to give each agent a checkout, [Vite](https://vite.dev/) to run the app, and [Portless](https://portless.sh/) to give each checkout a browser URL.
- Use [Pueue](https://github.com/Nukesor/pueue) to queue local checks, `lockf` to make one heavy command wait its turn, and [Fly.io Sprites](https://fly.io/sprites/) to run heavier checks in disposable environments. Add [Turborepo](https://turborepo.dev/) when the workspace has enough repeated work to justify it.
- Use [Wrangler](https://developers.cloudflare.com/workers/wrangler/) to generate binding types and deploy, and [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) to exercise local Worker bindings.
- Use [Vitest](https://vitest.dev/) to verify application behavior and [Playwright](https://playwright.dev/) to exercise full browser journeys.
- Use the [Design Tokens Community Group specification](https://www.designtokens.org/) as a reference for shared design values such as color and spacing.
- Use [Linear](https://linear.app/) to scope work, track dependencies, and record what shipped, and [GitHub Actions](https://docs.github.com/en/actions) to run the checks on every pull request.
- Use [Obsidian](https://obsidian.md/) for decision records, in a fresh vault we start during the course.
- Use [TypeSafe](https://typesafe.ai/) and its [Jev model](https://typesafe.ai/blog/introducing-system-one-models-and-jev) for decisions with a defined set of answers.
- Use [CleanShot X](https://cleanshot.com/) to mark up screenshots, [ffmpeg](https://ffmpeg.org/) to trim recordings, and [ElevenLabs](https://elevenlabs.io/) to generate narration.

## Repositories

- [stevekinney/agent-plugins](https://github.com/stevekinney/agent-plugins) is the marketplace for the plugins we'll use.
  - [stevekinney/peanut-gallery](https://github.com/stevekinney/peanut-gallery)
  - [stevekinney/historian](https://github.com/stevekinney/historian)
  - [stevekinney/brain-jar](https://github.com/stevekinney/brain-jar)
  - [stevekinney/loupe](https://github.com/stevekinney/loupe)
- [stevekinney/narrowleaf](https://github.com/stevekinney/narrowleaf) is the example application we'll build in the course.
- [stevekinney/bucket-brigade](https://github.com/stevekinney/bucket-brigade) gives screenshots and recordings a permanent link, so a capture can sit in a pull request or an issue.
- [stevekinney/turboflare](https://github.com/stevekinney/turboflare) is a Turborepo remote cache you run in your own Cloudflare account.

## Before you start

Have these installed and signed in before we start. Each one comes with a command that proves it.

- [Node.js](https://nodejs.org/) 24 or newer: `node --version`
- [pnpm](https://pnpm.io/installation): `pnpm --version`
- [Git](https://git-scm.com/): `git --version`
- The [GitHub CLI](https://cli.github.com/), signed in to an account that can create a private repository: `gh auth status`
- [Claude Code](https://code.claude.com/docs/en/overview), signed in: `claude --version`
- [Obsidian](https://obsidian.md/), for the vault in step 14
- A [Cloudflare](https://dash.cloudflare.com/sign-up) account, where Workers and D1 are both on the free plan, and a [Linear](https://linear.app/) account

The rest arrive when a step needs them: Playwright at step 12, Worktrunk, Portless, and Pueue at step 20, and Codex after the last step if you want to try the handoff.

## How work moves through Narrowleaf

Every change in the workshop follows the same path. A request lands in Linear's Backlog, gets groomed until a smaller model could build it without asking anyone, and only then becomes **Ready**. From there an agent builds it, a reviewer checks it against the issue, and it merges. Agents merge into project branches. Only you merge into `main`.

The first diagram covers intake and grooming. The fast path is for small issues you approve yourself. Everything else goes through the junior engineer, a read-only reviewer that asks the questions the builder would otherwise have to guess at.

```mermaid
flowchart TD
  intake["Intake<br/>owner's request"] --> plan["plan-work<br/>contract, project, issues"]
  intake -.->|"a single issue"| backlog
  plan --> backlog[("Backlog<br/>Linear")]
  backlog --> groom["groom-backlog<br/>research, ask the owner"]
  groom --> classify{"Classify size<br/>Jev proposes"}
  classify -->|"fast"| fast["Fast path<br/>owner approves"]
  classify -->|"full"| junior{{"Junior engineer<br/>up to 5 rounds"}}
  junior -->|"questions answered in the issue"| junior
  fast --> ready(["Ready<br/>the owner says so"])
  junior -->|"passes"| ready

  classDef skill fill:#eeedfe,stroke:#534ab7,color:#3c3489
  classDef gate fill:#e1f5ee,stroke:#0f6e56,color:#085041
  classDef state fill:#f1efe8,stroke:#5f5e5a,color:#444441
  class plan,groom,classify,fast skill
  class junior gate
  class intake,backlog,ready state
```

The second covers delivery. Stickler checks the diff against what the issue promised, not for general bugs, because CI and review bots already read every diff. Merging to `main` deploys to production.

```mermaid
flowchart TD
  ready(["Ready"]) --> pickup["Pickup check<br/>blocked? stale?"]
  pickup --> build["Build<br/>branch, tests, checks"]
  build --> stickler{{"Stickler<br/>max 3 rounds"}}
  stickler -->|"departures"| build
  stickler -->|"conforms"| pr["Pull request<br/>checks must pass"]
  build -.->|"fast path skips Stickler"| pr
  pr -->|"in a project"| agent["Agent merges<br/>into project branch"]
  agent --> done["All issues Done<br/>open PR to main"]
  done --> owner{{"Owner merges<br/>into main"}}
  pr -->|"no project"| owner
  owner --> live(["Live<br/>deploys on merge"])
  owner -.->|"projects only"| retro["Retrospective<br/>if warranted"]

  classDef skill fill:#eeedfe,stroke:#534ab7,color:#3c3489
  classDef gate fill:#e1f5ee,stroke:#0f6e56,color:#085041
  classDef state fill:#f1efe8,stroke:#5f5e5a,color:#444441
  class pickup,build,agent,done,retro skill
  class stickler,owner gate
  class ready,pr,live state
```

## Follow the workshop

We'll work through 25 steps, and the sidebar follows the same order. Steps 1 to 19 take one journey to production: set up the repository, design the Inbox, put the work in Linear, build it, review it, and ship it. Steps 20 to 23 build the system for changing it safely and ship the first upgrade through it. Steps 24 and 25 extend that system. Each step names the lesson to keep open while we do it.

1. **Introduce Narrowleaf**: Read [Narrowleaf Product Requirements](narrowleaf-product-requirements.md), then [Narrowleaf's First Release](narrowleaf-steel-thread.md) for the first thing we ship. [Towards Systems Thinking](why-systems.md) explains why the course is about systems and not prompts.
2. **Repository, instruction files and the Cloudflare template**: [User and Project Instructions](user-and-project-instructions.md) covers what belongs in the instruction files on day one. Then [scaffold the app](narrowleaf-stack.md#scaffold-the-app) from the Cloudflare template, give it a private repository, and write the starter `CLAUDE.md`.
3. **Hello world in development**: [Add the interface kit](narrowleaf-stack.md#add-the-interface-kit) and [prove the setup](narrowleaf-stack.md#prove-the-setup) with one route and two tests.
4. **Agree on the architecture**: [Agree on the architecture](narrowleaf-stack.md#agree-on-the-architecture) with the agent in rounds, starting with [where the task store lives](narrowleaf-stack.md#where-the-task-store-lives), and keep the decisions as a note in the repository and an artifact. [How Cloudflare Workers Run Your Code](cloudflare-workers.md) goes deeper on the runtime, and [D1, Durable Objects, and Realtime State](durable-objects-and-d1.md) has the reasoning behind the store choice.
5. **Design tokens and the prototype artifact**: [Set the tokens before the screens](design-language-and-prototype.md#set-the-tokens-before-the-screens) and [build four primitives](design-language-and-prototype.md#build-four-primitives) on them, so every later screen starts from the same small design system.
6. **Build the prototype**: [Read the Inbox boards](design-language-and-prototype.md#prototype-the-inbox) of the [Narrowleaf prototype](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw), [walk through their states](design-language-and-prototype.md#walk-the-states-together) with the agent, and keep the four design rows the first ticket needs.
7. **Into Linear**: Turn the first release into a Linear project of four ordered issues with [Planning and Task Contracts](planning-and-task-contracts.md), and build the grooming skill and the reviewer that decide when an issue is Ready.
8. **Linear habits as skills**: [Record the anchor commit](planning-and-task-contracts.md#record-the-anchor-commit) on the first ticket, then [turn the Linear habits into a skill](planning-and-task-contracts.md#turn-the-linear-habits-into-a-skill), so every session keeps the description as the contract, the comments as the log, the statuses current, and the project updates honest.
9. **Jev at the claim**: [Screen the ticket before the gates](jev.md#screen-a-ticket-before-the-gates). Put Ready issues that need a second look in [the Needs recheck view](jev.md#mark-it-in-linear).
10. **The Linear prompt template**: Write the standing instructions Linear hands a coding agent with an issue, and keep the claim yours, with [The Linear Prompt Template](linear-prompt-template.md).
11. **Stickler**: Set up [Independent Code Review](independent-code-review.md) before the first build: a fresh reviewer, the issue as the contract, and one verdict per criterion. Then [save the reviewer as a subagent](independent-code-review.md#save-the-reviewer-as-a-subagent), so every candidate gets the same review.
12. **Work the queue**: [Hand the first Ready issue to a fresh session](handing-off-a-ready-issue.md), build the local Inbox with [A Seeded Development User](seeded-development-user.md), and tag it `local-list`. Make persistence earn its green check with [A Persistence Check That Can Fail](persistence-check.md), review it, and tag it `persistent-list`. [Verification and Evidence](verification-and-evidence.md) and [Proving It Works](patterns-for-proving-it-works.md) carry the ideas further. Then add real users, on your machine for now, with [Sign-in, Sessions, and Authorization](sign-in-and-authorization.md). [Running Workflows](running-workflows.md) covers when a workflow earns its cost and how each agent gets its model.
13. **Code review**: Open a pull request for the sign-in change with [Code Review on a Pull Request](pull-request-review.md). Put review agents on it, read it in Linear, triage every comment against the issue, let Auto-fix take one, and merge the commit you reviewed. [Committee Review](committee-review.md) is the wider version.
14. **Obsidian as the second brain**: Start the vault and write the first decision record with [Where State Lives](where-state-lives.md).
15. **Design review**: [Name the flows and the states](visual-review.md#name-the-flows-and-the-states), then [build the capture skill](visual-review.md#build-the-capture-skill) that photographs them with Playwright.
16. **The screenshot gallery skill**: [Publish a gallery per issue and revision](visual-review.md#publish-a-gallery-per-issue-and-revision), mark up what's wrong and send it back, and [record the behavior a screenshot can't show](visual-review.md#record-what-a-screenshot-cannot-show). [What Loupe adds](visual-review.md#what-loupe-adds) compares yours with the packaged version.
17. **A good local version**: Stop and check what's running before it ships: three issues built, two tags pushed, and [the short list to settle before the first deploy](cloudflare-wrangler.md#before-the-first-deploy).
18. **Deploy to Cloudflare**: Deploy the reviewed commit and prove it on the live URL with [Cloudflare Wrangler](cloudflare-wrangler.md).
19. **In production**: [Save the checkpoint](cloudflare-wrangler.md#save-the-checkpoint): merge the live commit, tag it `private-list`, and write the rejoin card.
20. **Parallel work**: Prove two workstreams can coexist with [Worktrees](worktrees.md), [Worktrunk](worktrunk.md), and [Portless](portless.md). [Cloudflare Development Environments](cloudflare-development-environments.md) and [Isolating Test State](isolating-test-state.md) go deeper. Then deal with the machine itself in [Pueue, lockf, and Resource Contention](pueue.md).
21. **GitHub Actions**: Set up [GitHub Actions for Agents](github-actions-for-agents.md) around checks you can explain.
22. **Anything forgotten**: Two lessons no step has named yet. [The Enforcement Ladder](the-enforcement-ladder.md) helps you pick what would have stopped an agent that wandered, and [Linting for Agents](linting-for-agents.md) turns a repeated review finding into a rule.
23. **The next slices**: [Queue the next product slices](delivery-loop.md#queue-the-next-slices), [turn the delivery loop into a project skill](delivery-loop.md#turn-the-loop-into-a-skill), and ship the first upgrade through it. The skill is something you build in your workshop repository. Then [take on Clarify](delivery-loop.md#take-on-clarify) so Alex can turn a capture into a next action and complete it from Focus. [Skills](skills.md), [Configuring Skills](skill-configuration.md), [Goals and Loops](goals-and-loops.md), and [The Ralph Loop](the-ralph-loop.md) are the background.
24. **MCP and real time**: After Clarify, walk through the two scoped tools in [Deploying an MCP Server with OAuth](deploying-an-mcp-server-with-oauth.md), one to read the Inbox and one to capture into it. The connection issue can start as soon as the first upgrade ships. With Clarify and the connection both live, [use capture to prove the live Inbox](deploying-an-mcp-server-with-oauth.md#prove-capture-in-an-open-inbox).
25. **Retrospective, then features**: Run a [retrospective](retrospectives.md) and [schedule a review of its one change](routines-and-schedules.md#schedule-a-review-of-one-change). If a session went in circles instead of hitting a defect, start with [Recovering a Failing Session](recovering-a-failing-session.md). Then keep shipping slices through the loop.

If there's time left, three more things are ready: hand work between [Claude Code and Codex](claude-code-and-codex-together.md), build a [Claude Code Mod](claude-code-mods.md) to supervise the sessions doing the work, and package the workshop tool that has earned it, usually the grooming skill and its reviewer, with [Packaging and Publishing Plugins](packaging-plugins.md). Or take a bonus lap and do something a little silly with [Higgsfield](https://higgsfield.ai/).

We finish at "Improve and Package the System" in the sidebar. The four sections after it are marked Reference: environments and isolation for stacks other than ours, exemplar skills and subagents, hooks, loops, long sessions, and cost. Dip in when a step sends you there.

> [!NOTE] Prices, model names, and version numbers move quickly
> Everything here reflects the tools as of December 2026. The principles have held steady for a while now. The specific numbers won't.
