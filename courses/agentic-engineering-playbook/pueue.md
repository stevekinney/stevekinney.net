---
title: Pueue, lockf, and Resource Contention
description: 'See contention before you fix it, serialize heavy checks with Pueue or lockf, move broad suites to a Sprite or CI, and tell a regression from load.'
---

Three agents, three worktrees, one laptop. Each agent runs its own tests, and each run is green alone. Then a test that has never failed starts failing at random. Rerun it and it passes. Rerun the set and a different one fails.

The tempting fix is to raise a timeout. Don't. That failure is telling you about the machine, not the change. Your [worktrees are isolated](worktrees.md#prove-isolation-and-manage-capacity), so they don't share ports or data, but they still share one CPU, one pool of memory, and one disk.

## See the contention first

Don't build anything until you can watch the problem happen. Contention has a recognizable shape:

- A check passes when it runs alone and fails when it runs beside two others.
- The failures are timeouts, hung waits, and "server did not start in time" messages. They are rarely assertion failures with a wrong value.
- The failing test changes from run to run.

The cheapest confirmation takes two minutes. Run the focused check once with nothing else going and note how long it takes. Then start the same check from two or three worktrees at the same moment, with your machine's CPU and memory monitor open. If the checks slow down or time out only when they overlap, you have found contention. If one fails alone, it's a real failure: skip to [Regression or load](#regression-or-load).

Don't be surprised if nothing happens. In a dry run on a ten-core machine, two overlapping runs of Narrowleaf's unit tests took nine and ten seconds, about the same as one run alone. Queue the small check anyway to learn the commands. The trouble starts when several agents each run a check that starts servers and browsers.

## Queue focused jobs with Pueue

[Pueue](https://github.com/Nukesor/pueue) queues shell commands and runs them in the background. A daemon called `pueued` owns the queue. The `pueue` client submits jobs and reads their results. By default it runs one task at a time, so the checks take turns.

[Install it](https://github.com/Nukesor/pueue#installation) for your platform. Start the daemon with `pueued -d` if your installation has no service running. Run `pueue status` to confirm the client can reach it.

From the worktree you want to check, queue the project's [pnpm](https://pnpm.io/) test script, then look at the queue:

```sh
pueue add -- pnpm test
pueue status
```

The daemon runs the command in the directory where you queued it. It also captures the submitting shell's environment, so queue ordinary checks from a shell without deployment credentials. Tasks run through `sh -c`, so a shell alias you rely on won't exist.

If the task ID is `0`, `pueue follow 0` watches it and `pueue log 0` reads the saved output. Check `pueue status` for the result before calling the check green. A successful `add` only tells you the daemon accepted the command.

Queue a second check from a different [Worktrunk checkout](worktrunk.md). Each entry in `pueue status` should show the checkout where you submitted it, and the second should wait for the first. To let two checks run at once, run `pueue parallel 2`. The limit stays at 2 until you put it back with `pueue parallel 1`, and lowering it doesn't stop tasks already running. A bare `pueue wait` blocks until every task in the default group finishes, whoever queued it. To wait on your own task, keep its ID: `id=$(pueue add --print-task-id -- pnpm test)`, then `pueue wait "$id"`.

`pueue wait` exits 0 even when the task failed, so its status isn't the check's. Read the result from `pueue status`. In a script, ask for the JSON and test it with [jq](https://jqlang.org/):

```sh
pueue status --json | jq -e --arg id "$id" '.tasks[$id].status.Done.result == "Success"'
```

That line exits 0 for a task that succeeded and 1 for one that failed.

## Serialize with lockf

If all you need is for one heavy command to never overlap with itself, there's something simpler. On macOS and BSD, `lockf` takes an exclusive lock on a file, runs your command while it holds the lock, and releases the lock when the command exits.

```sh
lockf -k -t 600 /tmp/narrowleaf-test.lock pnpm test
```

Put the lock file outside every checkout, at one fixed path every agent uses. Don't build the path from `$TMPDIR`: it can differ between sessions, and two agents locking two different files never wait for each other. `-k` keeps the file, which the man page recommends when many processes compete. `-t 600` waits up to 600 seconds for the lock. A second agent running the same line simply waits its turn.

If `lockf` got the lock, you get the command's own exit status. If it didn't get it in time, `lockf` exits with 75 and the tests never ran. That's a contention result, not a test failure.

Linux has no `lockf`. It has `flock`, from util-linux, and this is the equivalent:

```sh
flock -w 600 -E 75 /tmp/narrowleaf-test.lock pnpm test
```

`-w 600` is the timeout and `-E 75` sets the exit code on a conflict, so the two forms behave the same.

## Allow a few at a time with sem

`lockf` lets one command through. For a machine-wide limit of two, use `sem`, which ships with [GNU Parallel](https://www.gnu.org/software/parallel/). It is a counting semaphore: with `-j 2`, a third caller waits for a free slot.

```sh
sem --fg --id narrowleaf-test -j 2 --semaphore-timeout -600 pnpm test
```

By default `sem` backgrounds the command and exits at once, hiding the exit status. `--fg` keeps it in the foreground and returns the command's own status. `--id` names the semaphore. Without it the name comes from your terminal, so agents in two terminals never see each other. A negative `--semaphore-timeout` gives up after that many seconds. A positive one is the trap: the man page says `sem` then takes the semaphore anyway.

On a timeout, `sem` prints a warning, never runs the command, and exits non-zero. That status can look like a failing test's, so read the warning: nothing was tested, so it is contention.

## Cap the workers inside one run

Queueing counts runs, not processes. [Vitest](https://vitest.dev/config/maxworkers) defaults to every core but one outside watch mode, so three runs on eight cores is twenty-one workers. Cap them on the command line:

```sh
pnpm exec vitest run --maxWorkers=2
pnpm exec playwright test --workers=2
```

Vitest's configuration file takes the same cap, as one more key in the `test` object you already have:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { maxWorkers: 2 } });
```

[Playwright](https://playwright.dev/docs/test-parallel) takes a `workers` option in `playwright.config.ts`. Multiply the runs you allow at once by the workers in each, and keep the product near your core count.

![Two panels. On the left, three Vitest runs with workers uncapped each start their own stack of workers, twenty-one red bars, each bar a worker, above a row of eight navy squares for eight cores: twenty-one workers on eight cores. An arrow leads to the right panel, which sets two dials: runs at once, with pueue parallel 2 or sem -j 2, and workers per run, with maxWorkers set to 2 for Vitest or workers set to 2 for Playwright. Runs times workers should stay near your core count.](assets/pueue-runs-and-workers.svg)

The cap exists to stop oversubscription, never to hide a slow test: lowering it to turn a flaky test green is raising a timeout by another name. A test that only passes with one worker shares state, which [Isolating Test State](isolating-test-state.md#write-tests-that-survive-a-busy-machine) covers.

## Cancel what you queued

Pueue's [README](https://github.com/Nukesor/pueue) lists the commands for stopping work. Every terminal on the machine talks to the same daemon and sees the same task list, so act on the ID `add` gave you, never on a number you guessed. `pueue kill "$id"` stops a running task. `pueue remove "$id"` takes a task off the list, and a running one has to be killed first. `pueue clean` clears every finished task from that shared list, not only yours, so read your logs first. Its [`--successful-only`](https://github.com/Nukesor/pueue/blob/main/CHANGELOG.md) flag keeps the failures to read.

Give a kind of work its own group and limit, as on Pueue's [groups page](https://github.com/Nukesor/pueue/wiki/Groups):

```sh
pueue group add browser
pueue parallel -g browser 1
pueue add -g browser -- pnpm exec playwright test
```

Tasks added without `-g` go to the default queue. When you're finished and nothing else is queued, `pueue clean` clears the finished tasks, `pueue group remove browser` deletes the empty group, and `pueue shutdown` stops the daemon for every terminal on the machine. [Stop processes and cancel jobs](resource-lifecycle.md#stop-processes-and-cancel-jobs) covers what to stop when a session ends.

## Send heavy work to a Sprite or CI

A queue or a lock makes heavy work take turns, but it still runs on your laptop. Broad browser suites, full builds, and anything that spawns many processes shouldn't run here at all.

My own preference: move load off the machine before you manage it on the machine. One lock around one known-heavy command is fine. A system of locks, slot pools, and session registries is a second project, and it will fail in its own ways. I've watched agents build exactly that, and the runs got slower and more fragile. The reasoning, and where the line sits, is in [Think twice about the big ones](tools-you-might-build.md#think-twice-about-the-big-ones).

Send it to CI, covered in [GitHub Actions for Agents](github-actions-for-agents.md#prove-the-revision-you-will-merge), or to a [Sprite](https://fly.io/sprites/), a disposable Linux machine you create, run commands on, and destroy. The `sprite` command line covers the lifecycle:

```sh
name="narrowleaf-check-$(git rev-parse --short HEAD)-$(openssl rand -hex 4)"
sprite create --skip-console "$name" || exit 1
sprite exec -s "$name" -- <command>
result=$?
sprite destroy --force "$name" || echo "Could not destroy $name. Remove it by hand." >&2
exit "$result"
```

Run it as a script, so `exit` ends the script and not your terminal. `--skip-console` stops `create` from opening an interactive console. The eight random characters make the name this run's alone, and `destroy` only runs after this run's `create` succeeded, so it can only reach the Sprite this run made. `destroy` is irreversible, so never point it at a fixed name another run might share.

The script exits with the check's status, not the cleanup's. Without `result`, a failed check followed by a clean `destroy` exits zero, and the caller reads a red run as green.

A Sprite tests what you pushed, not your working tree. Commit and push first, check out that exact commit inside the Sprite, run the check there, and record the commit's SHA with the result. A run there never covers uncommitted edits.

## Regression or load

A check is red. Is it your change, or the machine? Don't guess, and don't rerun it until it goes green. Run the failing check alone on the candidate, then alone on its exact base, close together in time so both see the same load. Pin the base to its commit SHA, not a branch name that may have moved. `wt switch --create load-base --base <sha>` makes a checkout at that exact commit and runs [the project's hooks](worktrunk.md#set-up-and-tear-down-with-hooks). A red CI run gets the same treatment; see [Prove the revision you will merge](github-actions-for-agents.md#prove-the-revision-you-will-merge).

Write down what you observed in a receipt:

```text
Candidate and base revisions:
Command, selection, and fixture:
Toolchain and execution environment:
Exit status and retained observation:
Evidence location and next decision:
```

Read the two results against this table.

| What you observed                                 | What it means and what you do                                                                                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Candidate fails, base passes                      | The change is the likely cause. Hand the worker the failing input, expected and observed results, and a reproduction.                                 |
| Candidate and base fail at the same assertion     | The failure is shared. Record it as a baseline problem and keep the release gate's actual state visible.                                              |
| The environment or inputs differ between the runs | The comparison is broken. Correct it before you decide anything.                                                                                      |
| Both pass                                         | Compare the fixture, the selected case, and the environment against the first receipt. Keep the issue open while the original failure is unexplained. |

Never raise a timeout to turn red into green. A timeout that fires under load is a measurement, and a bigger number only hides it. Remove the load with a queue, a lock, a Sprite, or CI, or find out what the check is really waiting for.

The machine isn't the only component that degrades under load; [so do you](verification-and-evidence.md#you-are-a-load-sensitive-component). Save the receipt with the issue you're working on. Next, [GitHub Actions for Agents](github-actions-for-agents.md) puts the checks you can explain on every pull request.
