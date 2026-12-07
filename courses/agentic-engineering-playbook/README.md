---
title: Agentic Engineering Playbook
description: 'Design the system your coding agents work inside, from worktrees, linting, and continuous integration to task contracts, skills, hooks, and verification.'
date: '2026-10-04'
---

You might not be writing as much of the code anymore—or _any_ of it. But, you're still in charge of the system that produces it. That system is the thing worth designing, and it's what this course is about.

The model is the part everyone argues about. I care a lot more about everything around it: the tools the agent can use, the information it starts with, what survives from one conversation to the next, and—most of all—the checks that decide whether it actually did the thing. Get those right and you can swap models without much drama. Get them wrong and no model will save you.

We'll use [Claude Code](https://code.claude.com/docs/en/overview) as the default **harness**—the program wrapped around the model that gives it tools, permissions, and context. **Context** is everything the model can see when it decides its next step: your messages, its instructions, and every file or command output so far. I'll call out where OpenAI's [Codex](https://learn.chatgpt.com/docs/codex/cli), another harness, does things differently. The tools are converging fast—Codex has its own instruction files, hooks, and subagents—so most of what you learn here carries over to whatever you use.

Two things to grab before you start:

- If you want working examples to borrow from, I keep my own collection of skills, agents, and other reusable pieces in [Repertoire](https://github.com/stevekinney/repertoire). It's packaged as a Claude Code plugin, so you can install it instead of just reading it.
- If you'd like a safe place to try things out, fork or clone [front-desk](https://github.com/stevekinney/front-desk). It's a little playground repository for the examples in this course, so you can let an agent loose without worrying about your real code.

Start with [Towards Systems Thinking](why-systems.md). After the foundations, set up the environment your agents will work in.

- [Worktrees](worktrees.md) gives each agent a checkout and shows you how to isolate servers, databases, and tests alongside it.
- [Linting for Agents](linting-for-agents.md) turns recurring mistakes into diagnostics an agent can act on.
- [GitHub Actions for Agents](github-actions-for-agents.md) runs the same checks on the revision you intend to merge and keeps the evidence.
- [How Cloudflare Workers Run Your Code](cloudflare-workers.md) follows a request through the runtime and shows where longer work belongs.
- [Cloudflare Wrangler](cloudflare-wrangler.md) walks through local state, typed bindings, and deployment for a Workers application.

Then follow [Narrowleaf’s first production workflow](narrowleaf-steel-thread.md) from a product promise to a hosted release. Use the same application to explore [D1 and Durable Objects](durable-objects-and-d1.md) and [deploy an MCP server with OAuth](deploying-an-mcp-server-with-oauth.md).

> [!NOTE] Prices, model names, and version numbers move quickly
> Everything here reflects the tools as of December 2026. The principles have held steady for a while now. The specific numbers won't.
