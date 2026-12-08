---
title: Dynamic Workflows
description: 'A dynamic workflow moves the plan out of prose and into a script that runs subagents, so Claude only sees the final answer and not every report.'
---

The word "workflow" gets used for a lot of things. It can mean your team's process, a [skill](skills.md) that walks the agent through steps, or a CI pipeline. Here it means one specific thing, so let's pin it down.

A **dynamic workflow** is a JavaScript script that orchestrates many [subagents](subagents.md)—helper agents that each start with a fresh context and a written brief and return only a final report. Claude writes the script for your task, and the workflow runtime built into Claude Code runs it in the background while your session stays responsive. Instead of representing the plan in words, you represent it in code.

Claude still _writes_ the plan. What moves into code is _running_ it. The loops, branches, and intermediate results live in script variables, so Claude's [context](why-systems.md)—everything the model can see when it picks its next step—gets only the final answer, not every report along the way.

![Claude's context on the left sends a workflow script to the right, and gets back only the final answer along a red arrow. The script is a blue container holding script variables for loops, branches and intermediate results, above a row of three subagents. Each subagent has a fresh context and a written brief, is fanned out by the script, and returns its report to the variables, not to Claude.](assets/dynamic-workflows-script-and-context.svg)

The control flow is ordinary code, so step order is deterministic. The agents inside it aren't: each is still a model, and its output can vary. OpenClaw's [Swarm](https://docs.openclaw.ai/tools/swarm), which fans out subagents from a [Code Mode](https://docs.openclaw.ai/tools/code-mode) script, is a similar idea under a different name.

The script breaks a large task into bounded units of work with definite interfaces between steps, then fans them out in parallel or runs them as a serial pipeline.

Workflows are one-offs by default: Claude writes a script for the task in front of it. You can save a script and re-run it exactly as written, which [Running Workflows](running-workflows.md) covers. If you'd rather capture the _design_ and let Claude write a fresh script for each task, put it in a skill instead.

## The vocabulary

These names come up constantly. They're mostly self-explanatory, and together they're the mental model.

- `meta`: A literal object that names and describes the workflow, and optionally lists its phases.
- `agent(prompt, opts?)`: Runs one subagent. Pass a `schema` (a JSON Schema describing the object you want back) and you get a validated object instead of prose.
- `pipeline(items, ...stages)`: Sends every item through every stage, each item moving at its own pace.
- `parallel(thunks)`: Runs a list of functions at once and waits for all of them before returning.
- `phase(title)`: Starts a named progress group in the `/workflows` view, so you can see where the run is.
- `log(message)`: Records a progress message for the run.
- `workflow(nameOrRef, args?)`: Runs another workflow as a sub-step—a saved one by name, or a script file by `{ scriptPath }`—and passes it arguments. Nesting stops at one level.
- `args`: The arguments the workflow was started with.
- `budget`: An object shaped like `{ total, spent(), remaining() }` that tracks the token target you set for the turn, so the script can size its fan-out to fit. With no target, `total` is `null` and `remaining()` is `Infinity`, so check `total` first.

Two of these, `workflow()` and `budget`, aren't on the public docs page. Run the bundled `/workflow-authoring` skill to load the reference Claude itself writes scripts from.

## A tiny example

Here's the smallest useful one. The first agent lists API routes, the pipeline sends each route to its own reviewer, and the script returns the findings. The uppercase names (`ROUTES`, `FINDING`) are schemas whose definitions I've left out to keep things short. `ROUTES` would be something like `{ type: 'object', required: ['items'], properties: { items: { type: 'array' } } }`.

```js
export const meta = { name: 'route-audit', description: 'Audit routes' };

const routes = await agent('List API routes as JSON', { schema: ROUTES });

const findings = await pipeline(routes.items, (route) =>
  agent('Review authorization on ' + route.path, { schema: FINDING }),
);

log('Reviewed ' + findings.length + ' routes');
return findings;
```

Notice what _isn't_ here. There's no instruction telling Claude to remember each finding or keep count. The script holds all of that, and the `return` is the only thing Claude sees.

One gap: there's no failure handling. `findings.length` counts failed items, so the log line can overstate how many routes were reviewed. And if the first call fails, the script dies one of two ways: a thrown error ends the run right there, or the call hands back `null` and `routes.items` throws on the next line. The section on errors and null results below explains both, and fixes the count.

## A bigger example

This one has two phases. A scanning agent finds the flaky tests, and then one agent per test proposes a fix.

```js
export const meta = {
  name: 'find-flaky-tests',
  description: 'Find flaky tests, propose fixes',
  phases: [
    { title: 'Scan', detail: 'grep test logs' },
    { title: 'Fix', detail: 'one agent per test' },
  ],
};

phase('Scan');

const flaky = await agent('grep CI logs for retry markers', {
  schema: FLAKY_SCHEMA,
});

phase('Fix');

const fixes = await pipeline(flaky.tests, (t) =>
  agent(`Propose a fix for ${t.name}`, { schema: FIX_SCHEMA }),
);

return fixes;
```

A few details are doing real work in that script:

- `meta` is a pure literal. No variables, calls, spreads, or template interpolation. `name` and `description` are required.
- Every `phase()` title matches a `meta.phases` entry exactly. If it doesn't, it gets its own separate progress group.

## Pipeline versus parallel

`pipeline()` lets each item advance through its stages independently, with no barrier between stages. That doesn't mean every item gets a worker right away: agents beyond the concurrency limit queue for a slot. If the whole fan-out fits the available slots, the slowest item sets the runtime. Larger fan-outs also pay for queued waves of work. The [workflow limits](https://code.claude.com/docs/en/workflows#behavior-and-limits) default to at most 16 concurrent agents, sometimes fewer on CPU-limited systems. You can change that number, which [Running Workflows](running-workflows.md#limits) covers.

`parallel()` is a barrier. It waits for every function in its list before it returns, so nothing after it starts until the slowest one finishes. Reach for it only when the next step needs every result at once, like deduplicating findings across all the reviewers.

The barrier's cost is easy to underestimate. Take three items and two stages, with enough agents to run them all at once and durations in minutes:

| Item | Stage 1 | Stage 2 | Its own path |
| ---- | ------- | ------- | ------------ |
| A    | 1       | 10      | 11           |
| B    | 1       | 1       | 2            |
| C    | 10      | 1       | 11           |

With a barrier between the stages, stage 2 can't start until C finishes stage 1, so the run takes 10 + 10 = 20 minutes. Pass each item along as soon as it's ready and the run takes as long as the slowest single path: 11 minutes. Same work, almost half the time, and the more the item durations vary, the bigger the gap. Calling `parallel()` once per stage, or `Promise.all` per stage in your own code, puts the barrier back. The [delegation economics experiment](/experiments/delegation-economics) lets you play with the numbers.

![Two timelines on the same minute scale, each with three items A, B and C running two stages. With a barrier between stages, a red line at minute 10 makes A and B wait for C before stage 2, so the run takes 20 minutes when parallel is called once per stage. Without a barrier, each item moves on when ready and the run ends at 11 minutes, the slowest single path, assuming enough agents to run all three at once.](assets/dynamic-workflows-pipeline-versus-parallel-timing.svg)

## Errors and null results

The [workflow documentation](https://code.claude.com/docs/en/workflows#what-the-saved-script-looks-like) describes several ways an `agent()` call can fail, and they reach your script in two shapes: a thrown error or a `null`.

The thrown error first. If structured output still fails schema validation after five attempts (the default), `agent()` throws an error containing the last validation failure. Catch it and record a failed item. If you don't, what happens depends on where the call sits: awaited directly, the error ends the run, but inside a `pipeline()` or `parallel()` stage the runtime swallows it and that item comes back as `null`. Either way, don't count that item as reviewed.

If an agent is stopped mid-run or hits an unrecoverable API error, `agent()` resolves to `null` instead, and `pipeline()` keeps that entry in its results. Check for both exceptions and nulls before reporting success.

Here's the tiny example's pipeline again, this time counting honestly:

```js
const findings = await pipeline(routes.items, async (route) => {
  try {
    return await agent('Review authorization on ' + route.path, { schema: FINDING });
  } catch (error) {
    return { path: route.path, failed: String(error) };
  }
});

const reviewed = findings.filter((finding) => finding && !finding.failed);
log('Reviewed ' + reviewed.length + ' of ' + routes.items.length + ' routes');
```

A validation failure becomes a recorded failure, a `null` stays a `null`, and neither one gets counted as a review.

That's the reason [Running Workflows](running-workflows.md) spends a while on failure modes, and why a run that finished isn't the same as a run that worked.

A workflow is a good place to put a plan you trust. It's a bad place to hide one you haven't checked.
