---
title: Deploying an MCP Server with OAuth
description: 'Follow a remote MCP connection through discovery, consent, token validation, and scoped tool calls on Cloudflare Workers.'
---

You want an assistant to read your [Narrowleaf inbox](narrowleaf-steel-thread.md). The browser already knows who you are. The assistant's [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) client still needs its own permission to call `list_inbox`. If you later give it permission to capture an item, that grant should reach only your account.

There are three parties. The MCP client acts on your behalf. The authorization server signs you in, asks what the client may do, and issues an access token. The MCP server receives that token and checks it before running tools. The last two roles can live in one service and still have distinct responsibilities under the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

## Follow the connection

```mermaid
sequenceDiagram
  accTitle: OAuth discovery, consent, and the first MCP tool call
  accDescr: The MCP client discovers the resource and issuer. The user approves access in the browser. The client exchanges a code using PKCE and makes a bearer-authenticated tool call.
  participant Client as MCP client
  participant Tools as MCP server
  participant Browser as User's browser
  participant Issuer as Authorization server
  Client->>Tools: Request to the protected MCP endpoint
  Tools-->>Client: 401 with protected resource metadata URL
  Client->>Tools: Get protected resource metadata
  Tools-->>Client: Canonical resource and issuer
  Client->>Issuer: Get issuer metadata and obtain a client ID
  Client->>Browser: Open authorization request
  Browser->>Issuer: Sign in and approve requested access
  Issuer-->>Browser: Redirect with an authorization code
  Browser-->>Client: Return to the registered callback
  Client->>Issuer: Exchange code with PKCE verifier and resource
  Issuer-->>Client: Access token
  Client->>Tools: Call a tool with the bearer token
  Tools-->>Client: Return authorized data
```

In the standard discovery flow, the [protected resource metadata](https://www.rfc-editor.org/rfc/rfc9728) tells the client which issuer protects the MCP URL. Issuer metadata describes the authorization and token endpoints and the client's registration options. The client obtains an ID using a Client ID Metadata Document, pre-registration, or dynamic registration as supported by the issuer and client. Check this on the hosts you intend to use. A working callback in a command-line test doesn't establish the same result in a hosted client.

[PKCE](https://www.rfc-editor.org/rfc/rfc7636) ties the authorization code to the client that began the flow. The client keeps a random verifier and sends its derived challenge in the authorization request. It proves possession of the verifier when exchanging the code. Carry the canonical MCP resource through authorization and token exchange so the token is usable at the intended resource. Use an established OAuth library for protocol checks, including redirect and issuer validation.

If you offer Google sign-in, that can establish the person's browser identity. The MCP client's access token still needs to be issued for your MCP endpoint by the authorization server that protects it. A login cookie and a token intended for a different API each belong to their own boundary.

## Decide what a tool may do

```mermaid
flowchart TD
  accTitle: Authorization checks before a tool reaches the application
  accDescr: The MCP server first validates the token, then checks the tool's scope and the user's current permission for the particular record.
  Request["Bearer-authenticated tool call"] --> Token{"Token valid for this MCP endpoint?"}
  Token -->|No| Challenge["401 bearer challenge"]
  Token -->|Yes| Scope{"Tool permission granted?"}
  Scope -->|No| Deny["403 insufficient scope"]
  Scope -->|Yes| Member{"User can access this record?"}
  Member -->|No| Block["Deny record access"]
  Member -->|Yes| Domain["Run the authorized domain operation"]
```

A scope describes a grant, such as `inbox:read` or `inbox:write`. Validate the token's authenticity, issuer, expiry, and intended resource at the MCP boundary. Then check the tool's scope and the user's current permission for the data it touches. Derive the user and workspace from verified context. Treat a workspace or record ID supplied by the client as a lookup key that still needs an ownership check.

| Connector grant and account | Read my inbox | Capture a new item | Read someone else's inbox |
| --------------------------- | ------------- | ------------------ | ------------------------- |
| Read scope only             | Allowed       | Denied             | Denied                    |
| Read and write scopes       | Allowed       | Allowed            | Denied                    |
| Revoked grant               | Denied        | Denied             | Denied                    |

Hiding a tool from discovery helps the client choose. Enforce the permission again on invocation. In Cloudflare's split-server example, `OAuthResourceServer.requiredScopes` advertises scope requirements. The handler still checks the verified scopes. [Cloudflare MCP authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/)

## Put the roles on Cloudflare

For a new [Streamable HTTP deployment](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/), start with one Worker and a stateless `createMcpHandler`. Cloudflare's [OAuth provider library](https://github.com/cloudflare/workers-oauth-provider) can supply the authorization and token protocol. Your application still owns sign-in, consent, and the permissions it grants. Use an existing authorization server if it already supports the discovery, resource binding, registration, and revocation behavior your clients need.

Start with one canonical HTTPS endpoint for MCP and stable public URLs for discovery and consent. The [Wrangler lesson](cloudflare-wrangler.md#deploy-and-check-the-result) covers deployment itself. Use a deployment-specific issuer and resource configuration, store grant state using the provider's documented backend, and keep it distinct from the application records the tools act on. If you later add more MCP servers, they can share one authorization server while requiring access tokens bound to their own resource URLs.

## Test the deployed connection

Use a real target client to start signed out, follow discovery, approve a read-only grant, list the tools, and read a synthetic inbox item. Try a write with that same token and verify both the refusal and the unchanged data. Then exercise a write grant and check the record through the application.

Try a token issued for the other environment and a record owned by a second synthetic workspace. Verify that the browser can complete the actual callback after sign-in and that declining consent issues no authorization code. Revoke one grant, then check what happens to its access and refresh tokens under your issuer's policy. A different active grant should keep working. [Verification and Evidence](verification-and-evidence.md) covers how to record those results without saving credentials or personal data.

A successful sign-in gets you to the interesting part. The release check is whether the connector can do what you granted it, and whether all the neighboring requests get refused.
