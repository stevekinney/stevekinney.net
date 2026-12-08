---
title: How Cloudflare Workers Run Your Code
description: 'Understand the Worker request lifecycle, CPU and elapsed time, and when to hand work to Queues, Workflows, Durable Objects, or Containers.'
---

In [Narrowleaf's first release](narrowleaf-steel-thread.md), Alex adds "Organize a meetup", reloads, and completes it. Each of those is one request and one response, and Sam, the second user, must never see the result. Now imagine Narrowleaf also needs to import a pile of old documents and run a native converter on each one. Both are backend work. They want very different runtimes.

> [!NOTE] Cloudflare-specific: this whole page describes the Workers runtime
> The general idea is that a request handler is short-lived, may be reused or thrown away between requests, and keeps nothing the user cares about in memory. On a hosted Node.js server the same handler is a long-lived process, so the same rule holds for a different reason: a restart or a second instance loses module state. See [Cloudflare or a hosted Node server](narrowleaf-stack.md#cloudflare-or-a-hosted-node-server) for the comparison.

A [Cloudflare Worker](https://developers.cloudflare.com/workers/) runs a handler in response to an event. For an HTTP request, Cloudflare selects an execution location and gives the handler a `Request`. Your code reads it, does some work, and returns a `Response`. The runtime can reuse a [V8 isolate](https://developers.cloudflare.com/workers/reference/how-workers-works/) across requests. A module variable might happen to be warm on the next request. Put anything the user expects to keep in durable storage.

![A left to right path. An HTTP request enters a Worker handler running in an isolate. The handler holds three inputs: request, env and ctx. From the middle of the handler, three arrows fan out. One goes to a binding for reading or writing. One returns or streams a response. One enqueues or starts durable work in Queues, Workflows, Durable Objects or Containers.](assets/cloudflare-workers-request-path.svg)

## The handler is the entry point

An HTTP handler receives `request`, `env`, and `ctx`. The first contains the method, URL, headers, and body. The second gives your code access to the resources declared in your [Wrangler configuration](cloudflare-wrangler.md#put-the-runtime-in-the-repository). The last is the [execution context](https://developers.cloudflare.com/workers/runtime-apis/context/), which can extend the lifetime of an invocation for short background work.

```ts
export default {
  fetch(request: Request): Response {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/health') {
      return Response.json({ status: 'ok' });
    }

    return new Response('Not found', { status: 404 });
  },
};
```

The health endpoint declares only `request` because it uses neither a binding nor the execution context. A real application can use the same event model for HTTP, [scheduled triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), and [queue consumers](https://developers.cloudflare.com/queues/configuration/javascript-apis/). A framework or router can own how the HTTP requests get dispatched. Narrowleaf's Worker entry point does exactly that: its `fetch` hands every request to React Router's request handler and does nothing else. Workers supports many [Node.js APIs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) with the appropriate compatibility settings, so check the APIs your dependencies actually call before picking the runtime.

Where you read a binding follows from that. React Router 8 no longer passes a load context to loaders, so a route imports `env` from `cloudflare:workers` and reads the binding there. Older guides, including some in Cloudflare's own framework documentation, show `context.cloudflare.env` and will not match this scaffold. The [stack page](narrowleaf-stack.md#bindings-and-the-local-simulator) shows the route and the local simulator that backs it.

## Measure CPU time and elapsed time separately

Say your Worker spends 5 milliseconds validating a request and waits a further 3 seconds for an upstream service. The user waits about 3 seconds. The Worker used about 5 milliseconds of active CPU, plus whatever it spent preparing and processing the upstream call. A CPU-heavy transform can hit a limit while an I/O-bound request that takes longer on the clock still runs. The limits depend on the invocation and plan. Check [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and use current [pricing](https://developers.cloudflare.com/workers/platform/pricing/) with measured requests, CPU, and storage usage.

![Three horizontal bars, not to scale, in two groups. For one request, the first bar shows the clock: a short solid block for validating the request, then a long dashed block for waiting on an upstream service, so the user waits about 3 seconds. The second bar shows only the CPU used, a short solid block of about 5 milliseconds. Below a divider, for a different request, a CPU-heavy transform is a solid bar shorter on the clock that can still hit a limit.](assets/cloudflare-workers-cpu-time.svg)

Stream a large response when you can pass it through in chunks. Buffering the whole payload consumes memory and delays the first byte. Measure where your data is, too. A nearby Worker can spend most of its time waiting on a distant database it calls three times in a row.

## Give longer work the right home

| What the work needs                                                     | Where I would start                                                                                                         |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A quick request and response                                            | A Worker handler                                                                                                            |
| Short work that can finish after the response                           | [`ctx.waitUntil()`](https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil), within its bounded lifetime |
| Jobs that should be delivered and retried after the response            | [Queues](https://developers.cloudflare.com/queues/), with idempotent consumers                                              |
| A multi-step process that must resume after a failure or a wait         | [Workflows](https://developers.cloudflare.com/workflows/), with persisted steps                                             |
| A named owner for state or a room's live connections                    | A [Durable Object](durable-objects-and-d1.md)                                                                               |
| A Linux executable, a native dependency, or a long-lived server process | A [Container](https://developers.cloudflare.com/containers/) or a traditional hosted service                                |

A Worker can take an upload, save it to [R2](https://developers.cloudflare.com/r2/), and enqueue the object key. A consumer can take that key and run the conversion in a Container if it needs a native binary. If you can do the work reliably with one Worker and a queue, stop there.

## When a Container belongs in the picture

A Cloudflare Container runs a Linux image. A Worker can route to a container instance associated with a Durable Object. The instance can sleep after inactivity and start again on demand. The next request then pays startup time, and a named instance doesn't make its local filesystem a durable database. Persist artifacts and application state somewhere that survives a restart. [Cloudflare's Container lifecycle and limits](https://developers.cloudflare.com/containers/platform-details/) describe the runtime constraints.

If the application needs an always-running worker process or already depends on native packages and a private network, price a conventional container or virtual machine against the Worker and Container combination. Compare the same workload's request latency, idle cost, and recovery behavior. For the inbox, I'd start with the handler and a database. I'd reach for a Container when the converter actually needs one.
