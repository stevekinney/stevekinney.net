---
title: Deploying an MCP Server with OAuth
description: 'Connect Claude Code or Codex to Narrowleaf with scoped OAuth grants, then watch consent, a denied call, and revocation each leave a visible result.'
---

An MCP server is a second front door to the product. The first one has a sign-in page, a session you can end, and an owner check on every task. The second one hands a tool to an assistant. If that tool can do everything Alex can do, was granted with one click, and can never be taken back, a helpful integration is one confused prompt away from being the incident.

So we build the second door with the same rules as the first. Alex signs in to [Narrowleaf](narrowleaf-steel-thread.md#one-task-three-checkpoints) with the passkey session from [Sign-in, Sessions, and Authorization](sign-in-and-authorization.md). An assistant asks to read Alex's Inbox and, only if Alex agrees, to add an item to it. Sam, the second user, gets a separate grant that reaches nothing of Alex's.

The [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) names three parties. The [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) client acts for Alex. The authorization server asks what the client may do and issues a token. The MCP server checks that token before running a tool. In Narrowleaf the last two are one application, and Alex proves who they are with the session they already have, not with a third-party identity provider.

## Follow the connection

![A sequence across four lifelines: MCP server, MCP client, Authorization server and the user's browser, in four phases. Discover: the client requests the endpoint, gets a 401 with a metadata URL, fetches the resource and issuer, then gets issuer metadata and a client ID. Consent: the client opens the authorization request in the browser, the user approves with their session, and the code returns through the browser callback. Exchange code: the client trades the code, PKCE verifier and resource for a token. Call tool, in teal: the bearer token call returns authorized data.](assets/deploying-an-mcp-server-with-oauth-authorization-flow.svg)

The [protected resource metadata](https://www.rfc-editor.org/rfc/rfc9728) tells the client which issuer protects the MCP URL. The client gets a client ID by a Client ID Metadata Document, pre-registration, or dynamic registration, whichever your issuer and target clients support. [PKCE](https://www.rfc-editor.org/rfc/rfc7636) ties the authorization code to the client that began the flow, and the canonical resource carried through both requests makes the token usable only at this endpoint.

> [!NOTE] Cloudflare-specific: the library that plays the issuer
> The general idea is one service that serves the discovery documents, the authorization and token endpoints, and the MCP endpoint, while your application owns sign-in and consent. Use an established OAuth library rather than writing these checks yourself. On Workers, Cloudflare's [OAuth provider library](https://github.com/cloudflare/workers-oauth-provider) supplies the protocol and `createMcpHandler` serves a stateless [Streamable HTTP](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/) endpoint from the same Worker. The library keeps its clients, grants, and tokens in a [Workers KV](https://developers.cloudflare.com/kv/) namespace, a key-value store in your account that the Worker reaches through a binding named `OAUTH_KV`. Give the binding no ID and `wrangler deploy` [provisions a namespace](https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning) on its own. To keep the commit you reviewed the one that ships, create it yourself before the pull request merges: in the branch's checkout, run `pnpm exec wrangler kv namespace create <any name> --binding OAUTH_KV`. In a dry run, Wrangler wrote the `kv_namespaces` entry into the Wrangler file itself. Commit that edit. On a hosted Node.js server, use any OAuth library that supports resource-bound tokens and mount the MCP handler beside it.

## Decide what a tool may do

![A column of steps runs top to bottom. A bearer-authenticated tool call passes three gates in order. First, is the token valid for this endpoint and the grant still active; a no returns a 401 bearer challenge. Second, is the tool scope granted; a no returns a 403 insufficient scope. Third, does the grant's owner own this record; a no denies record access. Only a call that passes all three runs the same task operation the app runs.](assets/deploying-an-mcp-server-with-oauth-tool-call-checks.svg)

The product's first integration has two scopes and no more. `narrowleaf.read` lets a client read the owner's Inbox. `narrowleaf.capture` lets it add one plain-text item to that Inbox. Neither edits, completes or deletes anything.

Validate the token's authenticity, issuer, expiry and resource at the MCP boundary, then the tool's scope, then the owner. Derive the owner from the grant, never from an argument. A task ID the client supplies is a lookup key that still needs the app's ownership check. Hiding a tool is a courtesy; enforce the scope on invocation.

> [!NOTE] Cloudflare-specific: advertising scopes
> In Cloudflare's split-server example, `OAuthResourceServer.requiredScopes` advertises scope requirements, and the handler still checks the verified scopes. The general idea is that the metadata helps clients ask for the right thing, and the check on each call is what enforces it. See [Cloudflare MCP authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/).

## Connect Claude Code or Codex

Hand the agent the contract, then connect [Claude Code](https://code.claude.com/docs/en/overview) or [Codex](https://learn.chatgpt.com/docs/codex/cli) to the deployed URL.

```text
Add one MCP endpoint at /mcp to Narrowleaf, served from the same deployment as
the app, with its own OAuth authorization in front of it. Two scopes only:
narrowleaf.read and narrowleaf.capture. Tools: one that lists the signed-in
owner's Inbox or, given a task ID, reads that one task, and one that adds a
single plain-text item to it. Both call the same task operations the app uses,
with the owner taken from the grant. The consent page must show the client's
name, always grant read, and leave capture unticked. Consent is recorded only
when the person submits, never on page load. Declining issues no authorization
code. Every grant is listed in the app's settings with a disconnect control, and
a disconnected grant is refused on the very next tool call, even if its token
has not expired. Return the commands, the revision, and what you observed.
```

The change has to be live before any of the steps below work. File it as its own issue in the Narrowleaf project first. Everything it depends on has shipped, so it has no blocker. Then review it and release it through [the delivery loop](delivery-loop.md#close-out-with-evidence), and confirm the live version is the commit that added `/mcp`.

Claude Code adds a remote server by name and URL. Replace the placeholder with your production origin, the one from the release you tagged `private-list`.

```sh
claude mcp add --transport http narrowleaf https://<your-narrowleaf-origin>/mcp
claude mcp list
```

Inside Claude Code, run `/mcp`, select `narrowleaf`, and follow the browser login. Per the [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp), `claude mcp login narrowleaf` starts the same flow from the shell, and `--no-browser` prints the URL instead of opening it.

Codex takes the same URL, and per its [MCP documentation](https://learn.chatgpt.com/docs/extend/mcp) its login command accepts a comma-separated `--scopes` list. For step 5 below, log in again with `--scopes narrowleaf.read,narrowleaf.capture`.

```sh
codex mcp add narrowleaf --url https://<your-narrowleaf-origin>/mcp
codex mcp login narrowleaf --scopes narrowleaf.read
codex mcp list
```

The person decides on the consent page: a client that requests both scopes still gets only what Alex ticks.

## Walk through consent, denial, and revocation

Run these in order against the deployed URL with practice accounts. In Alex's Inbox, capture "Check the venue calendar." and leave it unclarified. Check that no row reads "Confirm the meetup start time." before you start. This gives the read check a fresh capture even if you already moved "Organize a meetup" to Focus. Sign out before the first step.

| Step | What you do                                                                                                                   | What you should see                                                                                                                                                                        |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Connect a client while signed out of Narrowleaf                                                                               | The browser sends you to sign in with the passkey, then returns to the consent page                                                                                                        |
| 2    | Decline once                                                                                                                  | The client reports that authorization failed. Settings lists no connection                                                                                                                 |
| 3    | Connect again and approve read only                                                                                           | The client lists the tools. Asking it to list the Inbox includes "Check the venue calendar." Settings shows one connection with read. On Cloudflare it can take a minute or more to appear |
| 4    | Ask the assistant to add "Confirm the meetup start time."                                                                     | The call is refused for insufficient scope (HTTP 403); Claude Code reports that it needs additional permissions. Reload the Inbox: no new row                                              |
| 5    | Reconnect and also tick capture, then ask again                                                                               | The call succeeds. Reload the Inbox: exactly one "Confirm the meetup start time." row                                                                                                      |
| 6    | In another browser profile, enroll Sam with the first-enrollment secret, add a task of Sam's own, and connect a second client | Sam's grant lists only Sam's task. Asking it to read Alex's task by ID is refused, and Alex's task is unchanged on reread                                                                  |
| 7    | In Settings, disconnect Alex's grant                                                                                          | The next call from Alex's client is refused as unauthenticated (HTTP 401), though the token had not expired. Sam's grant keeps working                                                     |

Step 6 needs the [positive control](sign-in-and-authorization.md#prove-the-denial-is-about-ownership): Sam's token must succeed at listing Sam's own tasks before its refusal on Alex's task means anything. Record what you saw as [Verification and Evidence](verification-and-evidence.md#match-the-evidence-to-the-claim) describes, without saving tokens.

The trap in step 7 is the client's own logout. `claude mcp logout narrowleaf` clears the credentials on your machine, and only asks the issuer to revoke them if it supports revocation, so a copied token may keep working. Revocation is real only when the server refuses the next call from the client you disconnected.

A second trap is a consent page that records the grant on load: a prefetch would approve access nobody saw.

> [!NOTE] Cloudflare-specific: a grant list that lags
> Workers KV is [eventually consistent](https://developers.cloudflare.com/kv/concepts/how-kv-works/): a write can take a while to show up in a read. The library lists a person's grants from it. In a dry run against the deployed Worker, a new grant took about 30 seconds to appear on the Settings page, though its token worked at once. If step 3 shows no connection, wait a minute and reload Settings before you blame the build. Disconnecting was immediate: the next call got its 401 and the row was gone within a second. That walk ran from one machine, and Cloudflare says a change can take 60 seconds or more to reach its other locations, so a client somewhere else may get a few more calls in. On any host, a grant list and a revocation are only as fresh as the store they are read from.

## Prove capture in an open Inbox

Start after the Clarify journey works. Pass the walk above first, including the reload in step 5. That gives you a baseline for storage and scopes. Step 7 revoked Alex's grant. Reconnect Alex's client and approve both read and capture. Open Alex's Inbox and check that "Ask about Friday availability." starts out absent. Capture it through the connected assistant and see exactly one matching item in that open tab without refreshing.

Keep the saved rows in D1. Use the [Durable Object subscription design](durable-objects-and-d1.md) to send an invalidation after the write, and have the browser refetch through its normal authenticated route. Run the check with Sam's Inbox open in another browser context. Sam should see none of Alex's data. Disconnect Alex's capture grant again and try a different title. The assistant should report a refusal and neither Inbox should gain a row.

## A disposable task round trip

Read and capture are the product's integration. To demo the full round trip, have an assistant create, rename, and delete a task on a branch that is never merged or deployed, against a disposable store.

```text
On a branch that will never be merged, add three tools to the MCP endpoint:
create a task, edit a task's title, delete a task. Use the app's owner-checked
task operations and a disposable store. Create "Disposable demo task", rename
it, delete it, and reread the Inbox after each step. Return the commands and
what you observed.
```

The demo scope is not the product scope. Reads change nothing, and capture only appends a row Alex can remove. Edit and delete let one wrong guess destroy what the product exists to protect. If a later slice needs them, they arrive as their own scope and consent line through the [delivery loop](delivery-loop.md#pick-one-unblocked-ready-issue).

Next, a [retrospective](retrospectives.md) takes one failure from the build so far and turns it into a change to the system.
