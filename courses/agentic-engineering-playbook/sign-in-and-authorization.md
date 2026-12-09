---
title: Sign-in, Sessions, and Authorization
description: Add passkey sign-in and revocable sessions, derive the owner from the verified session, and prove Sam can't read or change Alex's tasks.
---

An agent will happily write a list query that works perfectly for one user, and a "complete this task" that completes whatever ID you hand it. In a single-user demo both are correct, and nothing in the demo can tell you whether Sam can read or change Alex's tasks.

So we don't find out by looking. We add real sign-in, make the server the only thing that decides whose task is whose, and write one test with two users that fails if we got it wrong. The [seeded development user](seeded-development-user.md) already gave us the rule: every task operation takes an owner. Now we change where that owner comes from.

## Write the third ticket

This is the third issue in [the Linear project](planning-and-task-contracts.md#set-up-the-linear-project), "Deploy a private task list." One ticket carries sign-in and the deployment, because neither is worth much without the other.

```text
Title: Deploy a private task list
Caller: Alex, signing in with a passkey at the production URL. In the live
  check, Alex is a synthetic account. Sam is a second synthetic user who exists
  only in the isolation test.
Starting state: The `persistent-list` build. The production target has no
  accounts and no tasks.
User action: Enroll a passkey and sign in. Add "Organize a meetup," reload, and
  complete it.
Expected observation: The Inbox loads only after sign-in and shows only the
  signed-in owner's tasks. One row survives the reload and stays completed.
  Signed out, or with a revoked session, a page request redirects to sign-in
  and a data request gets a 401 with no task data.
Check: An integration case with Alex and Sam through the real handlers and a
  disposable store. Sam lists only Sam's task. Sam's request to complete Alex's
  known task is refused and leaves it unchanged, and the same request from Alex
  is accepted. After the deploy, the live smoke check on that revision.
Failure witness: A handler that trusts the task ID the caller supplies, so Sam
  completes Alex's task by sending its ID.
Delivery boundary: The reviewed commit is the live version, the live smoke
  check passes at the production URL, and you tag that commit `private-list` in your workshop repository.
  The issue stays open until then.
```

Run it through both gates, add its anchor, and move it to Ready, the way you did for [the first ticket](planning-and-task-contracts.md#record-the-anchor-commit).

Two lines in that ticket need answers before anyone writes sign-in code: the production URL, because a passkey is bound to the hostname it was created on, and the production task store, because its entry in the configuration is part of what the reviewer reads. [Before the first deploy](cloudflare-wrangler.md#before-the-first-deploy) is the short list. Do it now, and put the hostname in the packet.

## Enroll a passkey

A **passkey** is a credential your device holds and the server verifies, so there's no password to leak or reuse. Enrollment is a short exchange: the server issues a one-time challenge, the browser asks the device to create a credential for this site, and the server checks the response.

What the server must verify is the part an agent skips: the response answers the challenge it issued, the origin is the one it expects, and the credential is for the hostname it expects. Only then does it store the public key and a signature counter against the user.

[SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server) covers the server half. `generateRegistrationOptions()` builds the challenge and `verifyRegistrationResponse()` checks the answer against `expectedChallenge`, `expectedOrigin` and `expectedRPID`. Sign-in uses `generateAuthenticationOptions()` and `verifyAuthenticationResponse()` the same way. Save the challenge between the two calls, or there is nothing to verify against.

![Two lanes, the server on the left and the browser and device on the right. The server issues a one-time challenge and saves it. The browser asks the device for a credential and sends back the response. The server then verifies the response against three expected values: the challenge it issued, the origin it expects, and the relying party ID, which is the hostname. Only after that does it store the public key and counter.](assets/sign-in-and-authorization-passkey-enrollment.svg)

Passkeys need a secure context (HTTPS, or `localhost`) and are bound to a hostname, called the relying party ID. For local development that means three things:

- `localhost` works over plain HTTP, and the documentation lists it as okay for local development. An IP address such as `127.0.0.1` can't be a relying party ID, because it has to be a name.
- The expected origin and relying party ID must match the address you actually open. A tool that gives each checkout its own name, such as [Portless](portless.md), changes both.
- A deployed app needs a real domain, so production and local values differ. The library accepts a list of each.

> [!NOTE] Cloudflare-specific: run the verify path in the Worker runtime
> The library's documentation lists Node and Deno as supported runtimes, not Workers. Run an enrollment and a sign-in through the Worker itself before you trust it. On a hosted Node.js server, the documented runtimes cover you.

Who may create an account is a decision, not a detail. Require something only you have for an account's first passkey, such as a secret set in the deployment, and that account's own session for any passkey after it. Otherwise anyone who finds the URL can make an account. [Type the environment](cloudflare-wrangler.md#type-the-environment) shows where a deployment secret goes.

## Keep sessions revocable

After sign-in, the server has to remember you, and only one way lets you say "that session is over." A **revocable session** is a record on the server. The cookie holds an opaque random identifier. The server stores a hash of it with the owner, an expiry and a revoked flag, and checks that record on every request. End the record and the next request fails. A signed token that carries its own claims stays valid until it expires, wherever it ends up.

Where that record lives depends on the task store you picked in [The Stack and the First Route](narrowleaf-stack.md#where-the-task-store-lives). The trap is a stale store, such as a cache or an eventually consistent copy. A session that is revoked but honored for another minute isn't revoked.

## Derive the owner from the session

The owner comes from the verified session, on the server. Nothing in the request body, the URL or a header is trusted to say whose task it is. The browser may say which task it has selected; the server decides whether that task belongs to the person asking. If I know a task's ID, I can still send it to the server, and knowing the ID doesn't give me ownership of it.

![Two columns. On the left, the browser holds a cookie with an opaque random identifier, may say which task it has selected, and is never trusted through the body, URL or a header to say whose task it is. On the right, the server looks up the session record, derives the verified owner from it, passes that owner and the selected task to the task handler, and accepts or refuses the request. Knowing an ID is not ownership.](assets/sign-in-and-authorization-session-to-owner-path.svg)

This reuses the one resolver from the seeded user page. A hosted session now feeds it a verified owner instead of the configured Alex, and nothing downstream changes. To run this on your own machine, turn the development identity off, as [Exercise real sign-in locally](seeded-development-user.md#exercise-real-sign-in-locally) describes.

## Hand the build to a worker

Those three sections are the build. Hand the ticket to a fresh worker with [a cold-start packet](handing-off-a-ready-issue.md#assemble-the-cold-start-packet), and add this:

```text
Build sign-in for the issue in the packet. Add passkey enrollment and sign-in
with SimpleWebAuthn, and verify the challenge, the expected origin, and the
relying party ID on the server. Read the allowed origins and relying party IDs
from configuration: localhost for local runs, and the production hostname in the
packet. An account's first passkey must present a secret read from the binding
FIRST_ENROLLMENT_SECRET, which the enrollment form asks for. A later passkey
needs that account's session. List that name in .dev.vars.example with a
placeholder value. Keep each session as a server record: an opaque cookie, and a
stored hash with the owner, an expiry, and a revoked flag, checked on every
request. Sign-out ends the record. Tell me where users, credentials, and
sessions will live before you build it; it has to be strongly consistent storage
that fits the task-store decision. Feed the verified owner into the one owner
resolver and leave the task functions alone. Signed out, a page request
redirects to the sign-in screen and a data request gets a 401. Keep the
development identity for the default local mode, add a second local mode with it
off, and make a deployed build refuse every request if it is ever switched on.
Run one enrollment and one sign-in against the local Worker, and report the
commands and what you saw.
```

When it comes back, add `FIRST_ENROLLMENT_SECRET`, with a local value of your own, to the ignored file that already holds the development-identity setting: `.dev.vars`, unless the agent chose another. The example file only carries a placeholder. Then run the second local mode yourself: enroll a passkey with that value, sign out, and sign back in. The first real passkey ceremony shouldn't be the one in production.

## Test with Alex and Sam

Hand the agent this:

```text
Add the smallest integration case that exercises owner isolation through the
real task handlers and the real task store, using a disposable store. Create two
users, Alex and Sam, each with a verified session, and seed one known task for
each. Do not mock the handlers or the store, and do not replace the code that
enforces ownership. As Sam, list tasks and expect only Sam's task. As Sam, send
the request that completes a task, with Alex's known task identifier, and expect
it to be refused. As Alex, list tasks and compare that task's title and
completion state to the starting values. Then send the same request as Alex and
expect it to be accepted. Return the exact command, the revision, and the actual
observations.
```

| Step                            | What you should see                                    |
| ------------------------------- | ------------------------------------------------------ |
| Sam lists tasks                 | Sam's task and no task of Alex's                       |
| Sam completes Alex's known task | The handler refuses the change                         |
| Alex lists tasks                | The same title and the same completion state as before |
| Alex sends the same request     | The handler accepts it, and the task is completed      |

This is what the [private list checkpoint](narrowleaf-steel-thread.md#what-each-checkpoint-has-to-prove) asks for. If the first auth test times out while the runtime starts, find out why before you touch the limit. A longer timeout hides a slow start; it doesn't explain one.

## Prove the denial is about ownership

A denial proves nothing if the request would have failed anyway: a wrong identifier, a signed-out client, a route that doesn't exist. An invalid session gets refused before ownership is ever checked, and then I've tested the sign-in gate twice and ownership not at all.

So the test needs a positive control. Put two receipts side by side, and add the one request that tells them apart.

|                             | Receipt A                                        | Receipt B                                  |
| --------------------------- | ------------------------------------------------ | ------------------------------------------ |
| Sam's list                  | Refused, because the context never authenticated | Sam's task only, with a successful request |
| Sam completes Alex's task   | Refused                                          | Refused                                    |
| Alex's task afterwards      | Unchanged                                        | Unchanged                                  |
| Alex sends the same request | Refused                                          | Accepted                                   |

Receipt A would pass every denial, and it tells you nothing, because a dead context refuses Alex too. Receipt B is the one to attach: the same request succeeds for Alex and is denied for Sam, and Sam's own list succeeded in between. That pair is the only evidence that the denial is about ownership. It's the [claim-to-evidence](verification-and-evidence.md#match-the-evidence-to-the-claim) rule applied to a security check. If the test runs without a session at all, repair it before you interpret a single denial.

## Signed out and revoked

| Case                                    | A page request                 | A data request                                   |
| --------------------------------------- | ------------------------------ | ------------------------------------------------ |
| Signed out (no session)                 | Redirect to the sign-in screen | Refused with a 401, and no task data in the body |
| Revoked (a real session that was ended) | The same redirect              | The same refusal                                 |

Test revocation with a session that worked first: sign in, make one successful request, end the session, repeat the request. The first success is your control; without it, you can't tell a revoked session from a broken one.

Keep public paths narrow, but not too narrow. The sign-in page, its assets and any route the client fetches for navigation must load signed out, or sign-in breaks in the browser while a command-line check still passes. Load the sign-in page in a real browser and follow a link.

## Review it before it ships

Save the passing command and revision. Then send the change through [the same independent review](independent-code-review.md#give-the-reviewer-the-contract) the persistence build got, with [the third ticket](#write-the-third-ticket) as the issue and the Alex and Sam receipt in the check results. Nothing is live yet, so the reviewer returns the live rows as due later and the issue stays open. The commit that comes out of that review is the one to [deploy](cloudflare-wrangler.md#match-the-deployed-revision), and the live smoke check closes those rows at the production URL.
