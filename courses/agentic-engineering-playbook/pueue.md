---
title: Pueue
description: 'Queue focused checks from separate worktrees, then recover the result and output by task ID.'
---

Two agents can finish editing at the same time. Their checks can still take turns. [Pueue](https://github.com/Nukesor/pueue) queues shell commands and runs them in the background. A daemon called `pueued` owns the queue. The `pueue` client submits jobs and reads their results.

## Queue a check from your worktree

[Install Pueue](https://github.com/Nukesor/pueue#installation) for your platform. Start the daemon with `pueued -d` if your installation has no service running. Run `pueue status` to confirm the client can reach it.

From the worktree you want to check, queue the project's [pnpm](https://pnpm.io/) lint script:

```sh
pueue add -- pnpm run lint
pueue status
```

The daemon runs the command in the directory where you queued it. It also captures the submitting shell's environment, so queue ordinary checks from a shell without deployment credentials. The task ID printed by `add` lets you come back in a different terminal and inspect the same task.

## Read the result

If the task ID is `0`, run `pueue follow 0` to watch it or `pueue log 0` to read the saved output. Check `pueue status` for the result before calling the check green. The successful `add` only tells you the daemon accepted the command.

Queue a second check from a different [Worktrunk checkout](worktrunk.md) and compare the two entries in `pueue status`. Each should show the checkout where you submitted it. Keep both directories around until their jobs finish. For full browser or load suites, use a hosted runner or a disposable [Sprite](https://fly.io/sprites/).
