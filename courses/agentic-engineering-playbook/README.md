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

## What we'll build and ship

Start with [Towards Systems Thinking](why-systems.md). Keep one real commitment in view as we take the app from a sketch to production.

1. Choose [Narrowleaf's first production workflow](narrowleaf-steel-thread.md), the smallest journey that needs an interface, application logic, and durable data. Compare deployment options, and get the local configuration and first Vitest check running.
2. Prototype the workflow, pick a few design tokens, and iterate on the screens. Set up intake and product updates in Linear, give work a [definition of Ready](planning-and-task-contracts.md#decide-when-an-issue-is-ready), and record decisions with dates and commits in a shared notebook. Try [Jev](jev.md) for lightweight triage once the criteria are clear.
3. Build the first issues, add [lint rules that catch recurring mistakes](lint-rules-for-agent-edited-code.md), and walk through the result by hand. [Mark up a screenshot](verification-and-evidence.md#turn-a-screenshot-into-a-review) when the interface misses the design. Review code for defects you can demonstrate, then [deploy and check the live workflow](cloudflare-wrangler.md#deploy-and-check-the-result).
4. Take on parallel work with [Worktrunk](worktrunk.md), [Portless](portless.md), and [Pueue](pueue.md). Turn the Linear loop into a [skill](skills.md), run [workflows](running-workflows.md), and use [GitHub Actions](github-actions-for-agents.md) to keep check results, screenshots, traces, and recordings tied to the revision they came from.
5. Extend the app with [D1 and Durable Objects](durable-objects-and-d1.md) and [MCP](deploying-an-mcp-server-with-oauth.md). Hand work between [Claude Code and Codex](claude-code-and-codex-together.md), build [Claude Code mods](claude-code-mods.md), and package and publish the tools that earn their keep as a plugin. Use [scheduled reviews](routines-and-schedules.md) to spot recurring failures and improve the workflow.

For a bonus lap, we'll try something a little silly with [Higgsfield](https://higgsfield.ai/).

> [!NOTE] Prices, model names, and version numbers move quickly
> Everything here reflects the tools as of December 2026. The principles have held steady for a while now. The specific numbers won't.
