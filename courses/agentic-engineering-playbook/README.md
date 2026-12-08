---
title: Agentic Engineering Playbook
description: 'Build and ship Narrowleaf with coding agents. Learn to scope work, review designs, run tasks in parallel, and prove what reached production.'
date: '2026-10-04'
---

You ask an agent to build one screen. It comes back with three new abstractions, a button you wouldn't click, and a green check you can't explain. Start a second agent and now both dev servers want the same port. How do you get from there to an app you'd trust with your own work?

Narrowleaf is the app we'll build to find out. It's a personal task app: you get whatever has your attention out of your head and into an Inbox, decide later what each thing means, and work from a list of what you can do now. The [Narrowleaf prototype](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw) draws the whole thing, screen by screen, if you'd like to look around before we start.

We're going to build it from an empty checkout to a private Inbox people can use. Alex adds "Organize a meetup," reloads, and completes it. We'll do that first with a seeded local user, then with real sign-in at the production URL. That one journey is the first release, and the course calls it the **steel thread**: the smallest journey that reaches the running system. Each stage is a Git tag: `local-list` at step 8, `persistent-list` at step 10, and `private-list`, the release itself, at step 12. Once that works, we'll build the system for changing it safely, queue the rest of the product in Linear, and take the first upgrade through that system. The upgrade gives existing tasks an Inbox state, so the app can tell a capture from an action without losing a task you already added. We tag it `first-upgrade` at step 19.

A to-do list is the demo every tool gets right. The trouble starts after it: state that has to survive a reload, a second user, a real deployment, two agents on one laptop, and a change to data that already exists. Each step of the workshop meets one of those early, while it's still cheap.

In 1994, David Allen drew 19 pages of screens for his "ultimate GTD app," and in 2019 he [shared them](https://gettingthingsdone.com/2019/07/david-allen-on-the-best-software-for-gtd/) in case someone could build it. [Getting Things Done](https://gettingthingsdone.com/what-is-gtd/) is his method for getting commitments out of your head, deciding what they mean, and reviewing what needs your attention. Those sketches are the starting point for Narrowleaf. You don't have to squint at them: [Narrowleaf Product Requirements](narrowleaf-product-requirements.md) is the short version, with wireframes.

We'll use [Claude Code](https://code.claude.com/docs/en/overview) as the default **harness**—the program wrapped around the model that gives it tools, permissions, and context. **Context** is everything the model can see when it decides its next step: your messages, its instructions, and every file or command output so far. I'll call out where OpenAI's [Codex](https://learn.chatgpt.com/docs/codex/cli), another harness, does things differently. The tools are converging fast—Codex has its own instruction files, hooks, and subagents—so most of what you learn here carries over to whatever you use.

## The project stack

We'll build Narrowleaf in TypeScript with [React Router 8 in Framework Mode](https://reactrouter.com/start/modes), style it with [Tailwind CSS](https://tailwindcss.com/) and [shadcn/ui](https://ui.shadcn.com/) components built on [Base UI](https://base-ui.com/), use [pnpm](https://pnpm.io/) for packages, and run the app on [Cloudflare Workers](https://developers.cloudflare.com/workers/).

Cloudflare is where we deploy, not what the course is about. Wherever a step depends on it, the lesson says so in a callout and names the general idea, so you can follow along on another host.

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
- [Obsidian](https://obsidian.md/), for the vault in step 2
- A [Cloudflare](https://dash.cloudflare.com/sign-up) account, where Workers and D1 are both on the free plan, and a [Linear](https://linear.app/) account

The rest arrive when a step needs them: Playwright at step 9, Worktrunk and Portless at step 13, Pueue at step 14, and Codex at step 20 if you want to try the handoff.

## Follow the workshop

The workshop runs in 24 steps, and the sidebar follows the same order. Steps 1 to 12 take one journey to production. Steps 13 to 19 build the system for changing it safely and ship the first upgrade through it. Steps 20 to 23 extend that system. Each step names the lesson to keep open while we do it.

![The 24 workshop steps as numbered tiles in three bands. Steps 1 to 12 are the steel thread, one journey to production, with tags local-list at step 8, persistent-list at step 10, and private-list, the release itself, at step 12. Steps 13 to 19 build the system for changing it safely and end with first-upgrade at step 19. Steps 20 to 23 extend the system. Step 24, a bonus lap, stands apart.](assets/workshop-at-a-glance.svg)

1. Introduce Narrowleaf and pick the first thing to ship. Read [Narrowleaf Product Requirements](narrowleaf-product-requirements.md), then [Narrowleaf's First Release](narrowleaf-steel-thread.md). [Towards Systems Thinking](why-systems.md) explains why the course is about systems and not prompts.
2. Start the second brain and give the agent a place to look. [Where State Lives](where-state-lives.md) covers the vault and decision records, and [User and Project Instructions](user-and-project-instructions.md) covers what goes in the repository.
3. Settle the stack and get one route running with [The Stack and the First Route](narrowleaf-stack.md). [How Cloudflare Workers Run Your Code](cloudflare-workers.md) and [D1, Durable Objects, and Realtime State](durable-objects-and-d1.md) go deeper.
4. Define the design language before asking for screens, in [Design Language and the Inbox Prototype](design-language-and-prototype.md).
5. Read the Inbox boards of the [Narrowleaf prototype](https://claude.ai/artifact/87Giz5HT9UXEx9Z9nhhoBw) and [walk through their states](design-language-and-prototype.md#walk-the-states-together) with the agent.
6. Turn the first checkpoints into a Linear project of four ordered issues with [Planning and Task Contracts](planning-and-task-contracts.md). [Jev](jev.md) is the optional triage helper.
7. Hand one Ready issue to a fresh session, following [Handing a Ready Issue to a Fresh Session](handing-off-a-ready-issue.md). When the agent wanders, [The Enforcement Ladder](the-enforcement-ladder.md) helps you pick what would have stopped it.
8. Build the local Inbox with [A Seeded Development User](seeded-development-user.md), and tag it `local-list`.
9. Make persistence earn its green check with [A Persistence Check That Can Fail](persistence-check.md). [Verification and Evidence](verification-and-evidence.md), [Proving It Works](patterns-for-proving-it-works.md), and [Linting for Agents](linting-for-agents.md) carry the ideas further.
10. Set up [Independent Code Review](independent-code-review.md), and tag the reviewed build `persistent-list`. [Committee Review](committee-review.md) is the wider version.
11. Add real users with [Sign-in, Sessions, and Authorization](sign-in-and-authorization.md).
12. Deploy the private list, prove it on the live URL with [Cloudflare Wrangler](cloudflare-wrangler.md), and tag it `private-list`.
13. Prove two workstreams can coexist with [Worktrees](worktrees.md), [Worktrunk](worktrunk.md), and [Portless](portless.md). [Cloudflare Development Environments](cloudflare-development-environments.md) and [Isolating Test State](isolating-test-state.md) go deeper.
14. Deal with resource contention when it shows up, using [Pueue, lockf, and Resource Contention](pueue.md).
15. Build a visual review skill, in [Visual Review with Galleries and Recordings](visual-review.md).
16. [Record the behavior a screenshot can't show](visual-review.md#record-what-a-screenshot-cannot-show).
17. Set up [GitHub Actions for Agents](github-actions-for-agents.md) around checks you can explain.
18. Plan the next product slices from the running app, at the start of [The Delivery Loop](delivery-loop.md).
19. [Turn the delivery loop into a project skill](delivery-loop.md#turn-the-loop-into-a-skill) and ship the first upgrade through it. [Skills](skills.md), [Configuring Skills](skill-configuration.md), [Goals and Loops](goals-and-loops.md), and [The Ralph Loop](the-ralph-loop.md) are the background.
20. Hand work between [Claude Code and Codex](claude-code-and-codex-together.md), then build a [Claude Code Mod](claude-code-mods.md) to supervise the sessions doing the work. [Running Workflows](running-workflows.md) covers when a dynamic workflow earns its cost.
21. Add an MCP server with two scoped tools, one that reads the Inbox and one that captures into it, in [Deploying an MCP Server with OAuth](deploying-an-mcp-server-with-oauth.md).
22. Run a [retrospective](retrospectives.md) and [schedule a review of its one change](routines-and-schedules.md#schedule-a-review-of-one-change). If a session went in circles instead of hitting a defect, start with [Recovering a Failing Session](recovering-a-failing-session.md).
23. Package and publish the workshop tool that has earned it, usually the grooming skill and its reviewer, with [Packaging and Publishing Plugins](packaging-plugins.md).
24. Take a bonus lap and do something a little silly with [Higgsfield](https://higgsfield.ai/).

The workshop ends at "Improve and Package the System" in the sidebar. The four sections after it are marked Reference: environments and isolation for stacks other than ours, exemplar skills and subagents, hooks, loops, long sessions, and cost. Dip in when a step sends you there.

> [!NOTE] Prices, model names, and version numbers move quickly
> Everything here reflects the tools as of December 2026. The principles have held steady for a while now. The specific numbers won't.
