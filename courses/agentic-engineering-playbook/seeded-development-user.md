---
title: A Seeded Development User
description: Build the local Inbox and open it as Alex with no sign-in screen, resolve that identity on the server, and prove the deployed app refuses the shortcut.
---

Put sign-in first and every local run, every test and every agent session starts at a login screen. Nobody builds the Inbox, because everybody is busy getting past the door.

Skip identity entirely and you get the opposite problem. Every query gets written for a world with one user, and adding a second user later means touching every one of them.

The cheap way out is a seeded development user. Local development opens straight into Alex's Inbox, but the code underneath already works the way it will with real accounts.

This is where the first issue, [Open the local Inbox](planning-and-task-contracts.md#write-the-first-ticket), gets built. The fresh session from [the hand-off](handing-off-a-ready-issue.md) has the packet and has already said the job back. The issue has two halves: the screen, and who it belongs to.

## Build the Inbox

Start with the screen. It's assembled from the four pieces in [Build four primitives](design-language-and-prototype.md#build-four-primitives), and the design rows in the ticket say what done looks like.

```text
Build the screen for the issue in the packet. Make the Inbox the index route in
app/routes.ts, and compose it from the four existing primitives: the capture
field, the task row, the completion control, and the empty state. Keep the tasks
in page state: no loader, action, or storage for the tasks yet. Leave out the
controls the prototype shows for later features. Give me the dev command and the
URL when it runs.
```

Check it yourself before you read any evidence: at 390 px and at desktop width, with the keyboard alone. When a design row fails, say what's wrong on the screen, the way [Make one visible correction](design-language-and-prototype.md#make-one-visible-correction) does.

Now reload. The list is empty, because the tasks live in the page. That's on purpose. Storage is [the next ticket](persistence-check.md), and its check needs a list that forgets.

## Open the app as Alex

Now the second half. When it's done, you start the app locally, open it, and land in Alex's Inbox with no sign-in screen, because the server already knows who Alex is.

| Step                                          | What you should see                                          |
| --------------------------------------------- | ------------------------------------------------------------ |
| Open the local URL in a fresh browser profile | Alex's Inbox, with no sign-in screen                         |
| Add "Organize a meetup"                       | One row                                                      |
| Open the same URL in a second fresh profile   | Alex's Inbox again, with no sign-in screen and an empty list |

The seeded user belongs to the server, not to your browser. The tasks still belong to the page, which is why the second profile starts empty.

## Resolve the identity on the server

The development identity is decided on the server, from configuration that exists only on a developer machine. It is never taken from the browser, a request header or a query parameter. If a request can say "I am Alex," it can say "I am anyone."

> [!NOTE] Cloudflare-specific: local-only configuration
> Local secrets and settings live in an ignored file beside the Wrangler configuration, such as `.dev.vars`, and stay out of Git (see [Type the environment](cloudflare-wrangler.md#type-the-environment)). On a hosted Node.js server the same idea is an environment file that is never deployed. The point is the same on both: the shortcut's switch lives where production can't inherit it by accident.

Hand the agent this:

```text
Add a development identity to Narrowleaf. Resolve the current owner on the
server, in one function, from a local-only setting that names the seeded user
Alex. Do not read the owner from the request body, the URL, a header, a cookie
the client can edit, or a query parameter. If the setting is absent, the
function must report "no owner" instead of falling back to Alex. Have the Inbox
route's loader call that function, show the owner's name on the page, and refuse
the request when there is no owner. Add a test with two cases. A request
carrying a header and a query parameter that claim another owner still resolves
to Alex. With the setting removed, the same request gets no owner. Return the
exact command and its output.
```

The check is the test in that prompt. With the setting present, a request that claims to be someone else is still Alex. With the setting removed, the same request gets no owner at all. You want to see both.

## Save the checkpoint

Walk the ticket's four design rows and the table above on the candidate, and run the owner test. When all three pass, the first issue is done. The worker committed on the branch its packet names. If that branch isn't `main`, merge it: `git switch main`, then `git merge <branch>`. Then push `main` in your workshop repository, tag the commit, and push the tag.

```sh
git push origin main
git tag local-list
git push origin local-list
```

`git rev-parse main origin/main local-list` should print the same commit three times. Then mark "Open the local Inbox" Done in Linear, with the evidence rows on it. That unblocks the next issue.

Nobody has reviewed this checkpoint independently. Review starts with the next ticket, with the review we set up in [Independent Code Review](independent-code-review.md). Next, [make the list survive a reload](persistence-check.md).

## Keep the shortcut honest

A shortcut needs three more things to stay safe as the app grows, and none of them can happen yet. Come back to each section at the step that needs it: the ownership rule when tasks move to the server, the real sign-in mode when [sign-in](sign-in-and-authorization.md) exists, and the refusal before you [deploy](cloudflare-wrangler.md). Your next step is still [the persistence check](persistence-check.md).

### One ownership rule for both paths

The seeded user and a hosted session must produce the same kind of owner value, and every task operation takes that owner. There is one rule, in one place, and no code path reads tasks without an owner.

![Two accepted sources, a local-only setting naming Alex and a verified session added later, both feed one single owner resolver in the center. Above it, a red dashed card lists what the client can edit: body, URL, header, a cookie the client can edit, and query. A crossed-out dashed arrow shows these are ignored. The resolver passes the owner to one card for the task operations: list, add, complete, and whatever a later slice adds, where the owner is required and every query filters on it.](assets/seeded-development-user-owner-resolver.svg)

The seeded user isn't a mock of authentication. It's one input to the same function that a verified session feeds later. Once [tasks are stored on the server](persistence-check.md), everything downstream (list, add, complete, and whatever a later slice adds) takes an owner as a required argument and filters on it. A function that can read a task without one is the bug, and it's the one an agent writes when the demo only has one user.

Ask the agent to prove it:

```text
List every function that reads or writes tasks and show where its owner argument
comes from. Report any function that accepts a task identifier without an owner,
and any place that builds an owner other than through the single resolver.
Change nothing.
```

Every owner should trace back to the one resolver. Anything else is work for the step you're on.

### Exercise real sign-in locally

A shortcut you can never turn off is a shortcut you'll ship. So add a separate, deliberate way to run the real sign-in flow on your own machine: a second run mode where the development identity is off and the app behaves like production.

Use `localhost` for this, not an IP address. A passkey is bound to a domain name, which an IP address is not, and browsers treat `localhost` as a secure context even over plain HTTP; [Enroll a passkey](sign-in-and-authorization.md#enroll-a-passkey) covers what that means. If a tool such as [Portless](https://portless.sh/) gives each checkout its own name, the expected origin has to be that name instead.

| Step                                   | What you should see                                 |
| -------------------------------------- | --------------------------------------------------- |
| Start the app in the real sign-in mode | A sign-in screen, not Alex's Inbox                  |
| Request a task route with no session   | A redirect to sign-in, or a refusal for an API call |
| Go back to the default mode            | Alex's Inbox again                                  |

Now the hosted path is exercised on your laptop, not first in production.

### Refuse the shortcut in production

The deployed app has to refuse the development identity. You prove it from outside: ask the deployed URL without a session and expect the sign-in screen, not Alex's Inbox.

Two properties make that true. The shortcut is off unless someone turns it on, and the deployed configuration never does. And if a deployed build ever finds the shortcut on, it refuses to serve anything, loudly, instead of quietly serving Alex's Inbox to the internet.

The trap is a switch that defaults to on, or a check that only reads a value an attacker or a misconfiguration can set. "Is this production?" answered from a request header or a hostname the client chooses is the second kind. Decide from the deployment's own configuration, and fail closed. Then test the refusal itself: run the app in its deployed mode with the shortcut deliberately enabled and watch every request fail.

> [!NOTE] Cloudflare-specific: a Worker has no startup hook
> A Worker can't refuse to boot, so the refusal is a check at the top of every request. On a Node.js server you can exit at startup instead. Either way the effect is the same: a build that is misconfigured can't serve.

Do the live version against the real URL as part of the [live smoke check](cloudflare-wrangler.md#run-the-live-smoke-check). Real credentials belong to the deployment, not to the agent's session; [Secrets](the-enforcement-ladder.md#secrets) explains why.
