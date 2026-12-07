---
title: Agentic Engineering Playbook
description: 'Build and ship Narrowleaf with coding agents. Learn to scope work, review designs, run tasks in parallel, and prove what reached production.'
date: '2026-10-04'
---

You ask an agent to build one screen. It comes back with three new abstractions, a button you wouldn't click, and a green check you can't explain. Start a second agent and now both dev servers want the same port. How do you get from there to an app you'd trust with your own work?

We're going to build Narrowleaf from an empty checkout to a production release. Along the way, we'll get specific about what the agent should build, make the interface worth using, and keep one task from turning into five. We'll find out which checks earn their time, how to run several changes without tripping over each other, and what it takes to say a feature works after it ships.

In 2019, David Allen shared 19 pages of hand-drawn screens for his [“ultimate” GTD app](https://gettingthingsdone.com/2023/01/david-allen-and-eric-mack-on-the-ultimate-gtd-app/). [Getting Things Done](https://gettingthingsdone.com/what-is-gtd/) is his method for getting commitments out of your head, deciding what they mean, and reviewing what needs your attention. Those sketches are the starting point for Narrowleaf. We’ll break ground with one workflow, from capturing a commitment to seeing it through.

We'll use [Claude Code](https://code.claude.com/docs/en/overview) as the default **harness**—the program wrapped around the model that gives it tools, permissions, and context. **Context** is everything the model can see when it decides its next step: your messages, its instructions, and every file or command output so far. I'll call out where OpenAI's [Codex](https://learn.chatgpt.com/docs/codex/cli), another harness, does things differently. The tools are converging fast—Codex has its own instruction files, hooks, and subagents—so most of what you learn here carries over to whatever you use.

## The project stack

We'll build Narrowleaf with [React Router 8 in Framework Mode](https://reactrouter.com/start/modes), use [pnpm](https://pnpm.io/) for the workspace, and run the app on [Cloudflare Workers](https://developers.cloudflare.com/workers/).

- Use [Worktrunk](https://worktrunk.dev/) to give each agent a checkout, [Vite](https://vite.dev/) to run the app, and [Portless](https://portless.sh/) to give each checkout a browser URL.
- Use [Pueue](https://github.com/Nukesor/pueue) to queue local checks, [Turborepo](https://turborepo.dev/) to coordinate workspace tasks, and [Fly.io Sprites](https://fly.io/sprites/) to run heavier checks in disposable environments.
- Use [Wrangler](https://developers.cloudflare.com/workers/wrangler/) to generate binding types and deploy, and [Miniflare](https://developers.cloudflare.com/workers/testing/miniflare/) to exercise local Worker bindings.
- Use [Vitest](https://vitest.dev/) to verify application behavior and [Playwright](https://playwright.dev/) to exercise full browser journeys.
- Use the [Design Tokens Community Group specification](https://www.designtokens.org/) as a reference for shared design values such as color and spacing.
- Use [Linear](https://linear.app/) to scope work, track dependencies, and record what shipped.
- Use [TypeSafe](https://typesafe.ai/) and its [Jev model](https://typesafe.ai/blog/introducing-system-one-models-and-jev) for decisions with a defined set of answers.
- Use [ffmpeg](https://ffmpeg.org/) to process recordings and [ElevenLabs](https://elevenlabs.io/) to generate narration.

## Repositories

- [stevekinney/agent-plugins](https://github.com/stevekinney/agent-plugins) is the marketplace for the plugins we'll use.
  - [stevekinney/peanut-gallery](https://github.com/stevekinney/peanut-gallery)
  - [stevekinney/historian](https://github.com/stevekinney/historian)
  - [stevekinney/brain-jar](https://github.com/stevekinney/brain-jar)
  - [stevekinney/loupe](https://github.com/stevekinney/loupe)
- [stevekinney/narrowleaf](https://github.com/stevekinney/narrowleaf) is the example application we'll build in the course.

## Follow the workshop

### Choose the first workflow and stack

Start with [Towards Systems Thinking](why-systems.md), then pick [one commitment to take all the way through Narrowleaf](narrowleaf-steel-thread.md). Compare deployment options, locate the local configuration, and get the first route and Vitest check running. Use [Wrangler's local setup](cloudflare-wrangler.md#use-the-frameworks-entry-point) when you start the app.

### Prototype and scope the work

Sketch the inbox states, choose a few [design tokens](https://www.designtokens.org/), and iterate on the prototype before writing tickets. Set up Linear intake and project updates, and record decisions in a shared notebook with dates and commits. Use the [definition of Ready](planning-and-task-contracts.md#decide-when-an-issue-is-ready) to review the first issues and their dependencies. Try [Jev](jev.md) for triage once you know what decisions it should help with.

### Build, review, and ship

Build the first end-to-end workflow from the issues in Linear. Add [lint rules](lint-rules-for-agent-edited-code.md) for mistakes the agent keeps making, then run the checks and try the workflow by hand. [Mark up a screenshot](verification-and-evidence.md#turn-a-screenshot-into-a-review) to show where the interface misses the design. Use [code review](verification-and-evidence.md#reviewing-agent-work) to find defects you can demonstrate, then [deploy the app and check the live workflow](cloudflare-wrangler.md#deploy-and-check-the-result).

### Run work in parallel

Once the first workflow is live, try two independent changes. Use [Worktrunk](worktrunk.md) to give each task a checkout, [Portless](portless.md) to give each server an address, and [Pueue](pueue.md) to let local checks take turns. [Prove isolation](worktrees.md#prove-isolation-and-manage-capacity) before assigning more work.

### Automate work and capture evidence

Turn the Linear issue loop into a [skill](skills.md) and make it a [repeatable workflow](running-workflows.md). Set up [GitHub Actions](github-actions-for-agents.md) with dependency caching and artifacts. Keep a screenshot gallery and short recordings so reviewers can see what changed and which revision produced the evidence.

### Extend the app and connect the agents

Add live state with [D1 and Durable Objects](durable-objects-and-d1.md) and expose an application operation through [MCP](deploying-an-mcp-server-with-oauth.md). Hand a task between [Claude Code and Codex](claude-code-and-codex-together.md), then build a [Claude Code mod](claude-code-mods.md) around a problem you saw in the workshop.

### Improve and schedule the workflow

Look back at a run and pick one recurring failure to fix. Package and publish the tools that proved useful as a plugin. Set up [scheduled reviews](routines-and-schedules.md) to see whether the fix holds. For a bonus lap, we'll try something a little silly with [Higgsfield](https://higgsfield.ai/).

> [!NOTE] Prices, model names, and version numbers move quickly
> Everything here reflects the tools as of December 2026. The principles have held steady for a while now. The specific numbers won't.
