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
> Use an established OAuth provider for discovery, client registration, and token validation. On Workers, Cloudflare's [OAuth provider library](https://github.com/cloudflare/workers-oauth-provider) handles that part, and `createMcpHandler` serves [Streamable HTTP](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/) from the same Worker. Give preview and production their own canonical HTTPS resource URLs and [Workers KV](https://developers.cloudflare.com/kv/) namespaces bound as `OAUTH_KV`. Narrowleaf's passkey session handles sign-in, and the application owns consent and the final permission check.

## Decide what a tool may do

![A bearer-authenticated tool call passes three checks. The endpoint checks the token and active approval. The handler selects the owner from the verified grant. That owner's Durable Object checks the grant and scope as part of the task operation. A revoked grant or missing scope stops the operation.](assets/deploying-an-mcp-server-with-oauth-tool-call-checks.svg)

`mcp:read` allows `list_inbox` with the same paging rules as the app. `mcp:capture` allows `capture_to_inbox` with a new UUID from the client and a plain-text title. Passing the same UUID again for the same capture returns the original result. Each scope can be granted on its own. The tool arguments never choose the owner.

The provider validates the token and resource. The app uses the verified grant to find the owner's Durable Object, where it checks revocation and scope in the same operation that touches the tasks. [Narrowleaf's grant decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0034-scope-and-revoke-mcp-client-grants.md) keeps this check beside the data so a disconnect takes effect as soon as the app records it, even while the provider still recognizes the bearer token.

An invalid or already revoked token before dispatch gets an HTTP 401. When the tool runs and the scope is missing, it returns an MCP error with `insufficient_scope` and status 403 in the result. If revocation wins during dispatch, the tool returns `invalid_token` with status 401 and performs no work. The [error decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0035-preserve-clarify-drafts-and-structure-mcp-errors.md) gives callers a stable error code and request ID.

## Connect Claude Code or Codex

Hand the agent the contract, then connect [Claude Code](https://code.claude.com/docs/en/overview) or [Codex](https://learn.chatgpt.com/docs/codex/cli) to the deployed URL.

```text
Add one MCP endpoint at /mcp, on the same deployment as the app. Accept
independent scopes mcp:read for list_inbox and mcp:capture for capture_to_inbox.
Bind pending consent to the signed-in browser session and issue a grant only
after an explicit Allow with a nonempty subset of the requested scopes. Show
the client name and let Alex clear either requested scope. An empty Allow
returns 422 with "Select at least one permission." and issues no grant or code.
Deny also issues no grant or code.
Resolve ownership from the verified grant. Check the specific app grant and
scope inside the same per-user Durable Object operation that reads or writes.
Show each approval separately under Profile > Connected apps. Disconnect only
the selected approval and deny its next tool call even if the bearer token
still looks valid to the provider. Report verification on the deployed revision.
```

File the connection and the live Inbox as separate issues. The connection waits for the first upgrade. The live Inbox waits for both the connection and Clarify. In the workshop, finish [Clarify](delivery-loop.md#take-on-clarify) before walking through the connection, and confirm the [live revision](cloudflare-wrangler.md#match-the-deployed-revision) before trying the client commands.

Claude Code adds a remote server by name and URL. Replace the placeholder with your production origin, the one from the release you tagged `private-list`.

```sh
claude mcp add --transport http narrowleaf https://<your-narrowleaf-origin>/mcp
claude mcp list
```

Inside Claude Code, run `/mcp`, select `narrowleaf`, and follow the browser login. Per the [Claude Code MCP documentation](https://code.claude.com/docs/en/mcp), `claude mcp login narrowleaf` starts the same flow from the shell, and `--no-browser` prints the URL instead of opening it.

Codex takes the same URL, and its [CLI reference](https://learn.chatgpt.com/docs/developer-commands#codex-mcp) shows how to request scopes as a comma-separated list. Request both, then choose the subset you want to verify on the consent page.

```sh
codex mcp add narrowleaf --url https://<your-narrowleaf-origin>/mcp
codex mcp login narrowleaf --scopes mcp:read,mcp:capture
codex mcp list
```

The consent page starts with the requested supported scopes selected. Alex can clear either one. Clear both and choose Allow to check that the page says "Select at least one permission." No approval appears in Profile, and Alex can correct the selection or choose Deny.

## Walk through consent, denial, and revocation

Run these in order against the deployed URL with practice accounts. In Alex's Inbox, capture "Check the venue calendar." and leave it unclarified. Check that no row reads "Confirm the meetup start time." before you start. This gives the read check a fresh capture even if you already moved "Organize a meetup" to Focus. Sign out before the first step.

| Step | What you do                                                                                                       | What you should see                                                                                                            |
| ---- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1    | Connect while signed out of Narrowleaf                                                                            | Passkey sign-in returns you to the consent page for that client                                                                |
| 2    | Deny once                                                                                                         | The authorization attempt ends without creating a Connected apps entry                                                         |
| 3    | Restart consent and clear Capture                                                                                 | `list_inbox` shows "Check the venue calendar." Profile lists a read-only approval                                              |
| 4    | Ask that client to capture "Confirm the meetup start time."                                                       | The tool reports `insufficient_scope` with status 403. A reload shows no new row                                               |
| 5    | Approve only Capture on a new connection and try again                                                            | A reload shows exactly one matching row. Replaying the capture UUID adds no duplicate. Listing fails with `insufficient_scope` |
| 6    | Approve Read and Capture together, then connect separately as Sam in another browser profile                      | Alex's new approval can do both. Sam can read Sam's own Inbox, which contains none of Alex's items                             |
| 7    | Under Profile → Connected apps, disconnect Alex's capture-only approval and retry it with its existing credential | The next call is refused. Alex's other approval and Sam's approval still work                                                  |

Test step 7 without asking the client to log out or clearing its credential. Otherwise the client can refuse locally before Narrowleaf sees the call. A second approval for the same registered client should have its own row, so confirm that the one you kept still works. Record the live version and the observed results without saving credentials. [Match the evidence to the claim](verification-and-evidence.md#match-the-evidence-to-the-claim) shows what to keep.

## Prove capture in an open Inbox

Start with Clarify live and the reload check passing. Keep Alex and Sam signed in with two separate browser contexts, each on the first page of their own Inbox. In Alex's browser, type an unsent draft in the capture field and leave the caret there. Now use Alex's authorized client to capture "Ask about Friday availability." with a fresh UUID.

Exactly one matching row should appear in Alex's open Inbox. The draft, caret, and focus should stay put. Sam's Inbox stays unchanged. Prove Sam's Inbox is connected by making a separate authorized capture as Sam and watching it appear there. Replay Alex's original UUID, then disconnect Alex's approval and try a different title. The replay creates no second row, and the disconnected client's call is refused without changing either Inbox.

The [live Inbox decision](https://github.com/stevekinney/narrowleaf/blob/8abd99e848d38189c51f05d9dcf00b2363f07db8/documentation/decisions/0036-refresh-the-open-inbox-after-remote-capture.md) keeps task rows in the owner's SQLite Durable Object. A successful new capture sends the new version over the same-origin WebSocket for that owner’s authenticated Inbox. The browser uses it as a signal to refetch through the normal Inbox route. Drop the connection, capture again, then reconnect to prove the Inbox catches up. Record both browsers against the same deployed revision.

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
