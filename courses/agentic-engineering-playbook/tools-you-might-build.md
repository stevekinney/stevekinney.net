---
title: Tools You Might Build Yourself
description: 'Seven gaps the existing tools leave, from an environment doctor to a resource-aware scheduler, with which ones are worth building and which to avoid.'
---

Once you run several agents in parallel, you start to notice what the existing tools don't do. [Git](https://git-scm.com/docs/git-worktree) gives you checkouts, [Worktrunk](https://worktrunk.dev/) gives you hooks, [Portless](https://portless.sh/) gives you URLs, and [Pueue](https://github.com/Nukesor/pueue) gives you a queue. None of them tells a fresh agent whether the environment is healthy, or finds the database a dead branch left behind.

So the temptation is to build something. Some of those gaps are an afternoon of work, and I'd close them today. Others are whole projects that fail in their own ways, and the cheapest way to fill them is to stop needing them.

This page sorts the seven. Every command lives in the lesson it links to.

## The gaps

| Tool                       | The gap                                        | What covers most of it today              | Lesson                                                                                              |
| -------------------------- | ---------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Environment provisioner    | A fresh checkout becomes runnable on its own   | Worktrunk hooks and a package script      | [Provisioning](agent-ready-development-environments.md#provisioning-and-teardown-you-can-run-twice) |
| Environment doctor         | Say why an environment is unhealthy            | A script that checks versions and ports   | [Doctor](agent-ready-development-environments.md#health-checks-and-a-doctor-command)                |
| Service discovery          | A program learns a checkout's URL and port     | Portless routes and the manifest          | [Find the URL](portless.md#let-an-agent-find-the-url)                                               |
| Test launcher              | Each test run gets its own server and store    | The test runner's web server and setup    | [Own server](isolating-test-state.md#give-a-test-run-its-own-server)                                |
| Environment registry       | One list of every environment and its owner    | Git's worktree list and the process table | [Registry](resource-lifecycle.md#keep-a-registry-only-when-you-must)                                |
| Resource-aware scheduler   | Admit work by CPU, memory, and browser budgets | A queue, a lock, a worker cap, or CI      | [Sprite or CI](pueue.md#send-heavy-work-to-a-sprite-or-ci)                                          |
| Resource garbage collector | Remove what agents created and nobody removed  | Teardown hooks, expiry, a dry-run script  | [Orphans](resource-lifecycle.md#find-and-collect-orphans)                                           |

## Build the small ones first

Four of the seven are small. Build them.

- **environment provisioner**: a Worktrunk hook that calls one package script. The script installs, copies the local settings a new checkout lacks, applies migrations, and writes the manifest. Run it twice and you get the same checkout.
- **environment doctor**: a second script that reads the manifest and reports what is wrong, so the agent doesn't have to guess.
- **service discovery**: not a tool at all. It's a line of output from the provisioner and a key in the manifest. [Portless](portless.md#let-an-agent-find-the-url) can already print its routes as JSON, so a program can ask it directly.
- **test launcher**: the per-run setup for a test run. It makes a run identifier, starts a server on a port nothing else holds, points the store at a new folder, and removes the folder when the run passes. In practice it's a package script and a few lines of test-runner configuration.

Each has one input and one output, and none keeps state between runs, so none can drift.

## Think twice about the big ones

The other three share a trait: they hold state about the world, and the world changes without telling them.

A **registry** would record every environment, its owner, its ports, and its databases. It's a second source of truth, and the first one is the machine. An agent killed halfway through setup changes the machine without touching the registry. Derive the list from what exists instead.

A **resource-aware scheduler** would admit a test run only when there's enough CPU, memory, and browser capacity free. I'd skip it. Load that you can move to CI or a disposable machine is load you don't need to schedule, and one lock around one known-heavy command covers most of the rest.

A **garbage collector** would find resources whose owner is gone and delete them. It's the most dangerous of the three: a program whose job is deleting, running on guesses. If you still need one, make it the smallest version: dry-run by default, it lists what it would remove and why, it touches only what carries an owner tag whose owner is gone, and it stops when it can't list the owners. Better, give remote things an expiry so forgetting them is harmless. [Leases and expiration](resource-lifecycle.md#leases-and-expiration) covers that, and it removes most of what a collector would do.

## Before you build any of them

Write four things down before you write the first line, in the pull request that adds the tool:

- **the failure it catches**: one sentence, in terms of something that went wrong
- **the evidence**: where that failure happened, with a log, a receipt, or a ticket, not a feeling that it probably will
- **the smallest version**: the version that catches that failure and nothing else
- **the review date**: when you will check whether it caught anything

On that date, look. A tool that has caught nothing, duplicates another, or guards against a cause that turned out not to be real is a removal candidate, and removing it weakens nothing.
