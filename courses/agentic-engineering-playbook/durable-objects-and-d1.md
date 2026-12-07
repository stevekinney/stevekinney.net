---
title: D1, Durable Objects, and Realtime State
description: 'Choose a home for relational data and live coordination, then trace how React Router 8 reaches those services on Cloudflare.'
---

Two people open the same project. One changes its title and the other is still looking at the old one. Before you add a socket, decide which part of the system owns the new title and which part tells the other browser to go get it.

[D1](https://developers.cloudflare.com/d1/) gives your Workers a managed SQLite database. It's a good home for the records you query together, such as an inbox capture, its resulting project, and that project's actions. A [Durable Object](https://developers.cloudflare.com/durable-objects/) gives you a named instance that handles requests for a particular identity, with storage scoped to that instance. A project, room, or workspace can have a consistent place to send messages even when its users reach different Workers.

## Pick the owner of the data

| Question                                | D1                                                                      | Durable Object                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| What do callers address?                | A database and its tables                                               | An object ID, such as one room or workspace                                                    |
| What fits naturally?                    | Relational queries, joins, and reports across the application's records | State, coordination, alarms, and connections scoped to one identity                            |
| Where does the data live?               | In a managed database with its own schema                               | In the object's durable storage, which can use SQLite                                          |
| How do other users learn about changes? | Re-fetch, poll, or add a separate notification path                     | Connected clients can receive messages from the object                                         |
| What boundary shapes queries?           | A query sees the tables in its database                                 | Each object sees its own storage. Cross-object reports need another projection or aggregation. |

Both can use SQL. I'd choose D1 for [Narrowleaf's first hosted version](narrowleaf-steel-thread.md) because the inbox, projects, and follow-ups need to be queried together. D1 can apply related prepared statements in a [transactional batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch), which fits marking a capture processed and writing its resulting records together. I'd try refresh after writes and on tab focus before adding live connections. If you're building a chat room whose state and clients already belong to that room, a Durable Object can own both the room's state and its connections.

## Add a room when people need live updates

For a live project view, keep the records in D1 and give a Durable Object responsibility for the project's subscriptions. Derive the room from the project and workspace after authorizing the caller. Do the same membership check on connection and enforce current permission wherever a write goes through. A browser choosing a room name doesn't get to choose what it can read.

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

In Narrowleaf, the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/) runs the Worker entry point during development. That entry point forwards page and data requests to [React Router 8 in Framework Mode](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/). It authorizes WebSocket upgrades before forwarding them to the project's Durable Object.

```mermaid
flowchart TD
  accTitle: How requests reach React Router and live project rooms
  accDescr: The Worker forwards page and data requests to React Router. It checks access before sending WebSocket upgrades to the project's Durable Object.
  Browser["Browser"] --> Worker["Worker entry point"]
  Worker -->|Pages and data| Router["React Router loaders and actions"]
  Router --> Database["D1 database"]
  Worker -->|WebSocket upgrade| Authorize["Check project access"]
  Authorize --> Room["Durable Object room"]
```

Run one protected page read and one WebSocket upgrade locally. Then repeat both against the built app. Check that the page and socket enforce the same project membership, including when the session expires. For the commands and local state paths, return to [Cloudflare Wrangler](cloudflare-wrangler.md).
