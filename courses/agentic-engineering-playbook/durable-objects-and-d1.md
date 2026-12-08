---
title: D1, Durable Objects, and Realtime State
description: 'Choose a home for relational data and live coordination, then trace how React Router 8 reaches those services on Cloudflare.'
---

Alex adds "Organize a meetup", reloads, and the row is still there. Sam signs in a minute later and must not see it. Both facts come from the same decision: which part of the system owns the task, and how a request finds only its owner's rows. If you later add a live view, the same question returns as which part owns the new title and which part tells the other browser to go get it.

> [!NOTE] Cloudflare-specific: D1 and Durable Objects are Cloudflare's storage products
> The general idea is to choose between one shared database that every request queries by owner and a separate unit of state per owner or room. On a hosted Node.js server the first is a Postgres or SQLite database reached through a connection string, and the second is a process or actor per room. [Where the task store lives](narrowleaf-stack.md#where-the-task-store-lives) lays out both options and what would tip the choice, and [bindings and the local simulator](narrowleaf-stack.md#bindings-and-the-local-simulator) says how a Worker reaches either one.

[D1](https://developers.cloudflare.com/d1/) gives your Workers a managed SQLite database. It's a good home for the records you query together, such as Alex's inbox tasks and, later, the projects and actions they become. A [Durable Object](https://developers.cloudflare.com/durable-objects/) gives you a named instance that handles requests for a particular identity, with storage scoped to that instance. A project, room, or owner can have a consistent place to send messages even when its users reach different Workers.

## Pick the owner of the data

| Question                                | D1                                                                      | Durable Object                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| What do callers address?                | A database and its tables                                               | An object ID, such as one room or one owner                                                    |
| What fits naturally?                    | Relational queries, joins, and reports across the application's records | State, coordination, alarms, and connections scoped to one identity                            |
| Where does the data live?               | In a managed database with its own schema                               | In the object's durable storage, which can use SQLite                                          |
| How do other users learn about changes? | Re-fetch, poll, or add a separate notification path                     | Connected clients can receive messages from the object                                         |
| What boundary shapes queries?           | A query sees the tables in its database                                 | Each object sees its own storage. Cross-object reports need another projection or aggregation. |

Both can use SQL. I'd choose D1 for [Narrowleaf's first hosted version](narrowleaf-steel-thread.md) because the inbox, and later projects and follow-ups, need to be queried together. D1 can apply related prepared statements in a [transactional batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch), which fits the later clarify step: marking a capture processed and writing its resulting records together. I'd try refresh after writes and on tab focus before adding live connections. If you're building a chat room whose state and clients already belong to that room, a Durable Object can own both the room's state and its connections.

The other fair shape for Narrowleaf is one SQLite-backed Durable Object per owner. Sam's requests then reach Sam's object, and there is no query that could return Alex's rows. With D1, every query has to filter by an owner taken from the verified session, and the isolation check proves it does. Either way the check is the same: Sam cannot read or change Alex's task.

## Add a room when people need live updates

For a live project view, keep the records in D1 and give a Durable Object responsibility for the project's subscriptions. Derive the room from the project and its owner after authorizing the caller. Do the same membership check on connection and enforce current permission wherever a write goes through. A browser choosing a room name doesn't get to choose what it can read.

```mermaid
flowchart TD
  accTitle: D1 owns the record and the Durable Object notifies viewers
  accDescr: Authorized edits commit to D1. After the commit, a Durable Object notifies connected clients, which re-fetch the project from the application.
  Edit["Browser submits an edit"] --> Authorize["Worker checks membership and version"]
  Authorize --> Save["Commit project change in D1"]
  Save --> Notify["Notify the project's Durable Object"]
  Notify --> Socket["Send an invalidation to connected viewers"]
  Socket --> Refresh["Viewers re-fetch the authorized project"]
  Refresh --> Read["Read the current project from D1"]
```

Start with an invalidation message that carries a project revision. The viewer can fetch the current record through the normal application route. Handle duplicates, stale responses, and a missed notification by comparing versions and re-fetching when the connection opens again. With [D1 read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/), preserve the consistency the flow needs by using the appropriate session or reading from the primary. A socket message arriving first can't make a replica catch up.

The commit and the notification cross a service boundary. If the commit succeeds and the notification fails, reconnecting must still show the saved edit. When delivering every change becomes a requirement, use a persisted record of pending notifications and retry delivery. Keep that additional write path out of the first version if a re-fetch meets the requirement.

Use the [WebSocket Hibernation API](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) for an idle room that should keep clients connected. The object can lose its in-memory state while the connections stay open. Store durable state in storage and put any connection metadata you need after wake-up in the socket attachment. Test with two clients, one disconnected client, and one client whose access changes. A connected UI should never be the only place that knows the current state.

## Follow the request through React Router

In Narrowleaf, the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/) runs the Worker entry point during development. That entry point forwards page and data requests to [React Router 8 in Framework Mode](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/). A route reads the task store through a binding it imports from `cloudflare:workers`; React Router 8 passes no load context, so guides that read `context.cloudflare.env` are out of date for this scaffold. If you add live updates, the entry point also authorizes WebSocket upgrades before forwarding them to the project's Durable Object.

```mermaid
flowchart TD
  accTitle: How requests reach React Router and live project rooms
  accDescr: The Worker forwards page and data requests to React Router. With live updates added, it checks access before sending WebSocket upgrades to the project's Durable Object.
  Browser["Browser"] --> Worker["Worker entry point"]
  Worker -->|Pages and data| Router["React Router loaders and actions"]
  Router --> Database["The task store"]
  Worker -->|WebSocket upgrade| Authorize["Check project access"]
  Authorize --> Room["Durable Object room"]
```

Once sign-in exists, run one protected page read locally, then against the built app, and check that signed in as Sam it never returns Alex's task. If you add live updates, do the same with one WebSocket upgrade and check that the page and socket enforce the same project membership, including when the session expires. For the commands and local state paths, see [Cloudflare Wrangler](cloudflare-wrangler.md), which comes later in the workshop.
