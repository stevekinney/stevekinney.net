---
title: Narrowleaf's First Production Workflow
description: 'Use a GTD application to turn a large product idea into one complete workflow, with clear product rules and a production release gate.'
---

Maya asks you to revise a proposal. You capture the message, review the scope, and check that action off. The proposal still hasn't gone anywhere. If the app marks the whole project done, it has a very satisfying checkmark and a fairly serious misunderstanding of what you promised Maya.

Narrowleaf is a case study in building an application around [Getting Things Done](https://gettingthingsdone.com/what-is-gtd/). The larger product is a place to think through commitments, see who's waiting on whom, and review work at different levels. I’d start with a **steel thread**—one real user journey that runs through the interface, domain logic, storage, and production deployment. For Narrowleaf, take Maya's request from capture to an outcome the user can deliberately close.

## Choose the first deployment target

Sketch the capture, clarify, and review screens before you build them. A static preview can show whether you understand the interface. A hosted Node.js service with a database is also a reasonable deployment option, particularly if you depend on Node-specific libraries. We're using [Cloudflare Workers](cloudflare-workers.md) so we can exercise the request runtime and its D1 bindings locally and keep the deployment small.

Start with the [React Router 8 Cloudflare setup](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/). Find the route map, Vite configuration, Worker entry point, and Wrangler configuration before changing them. Keep developer secrets in an ignored local file. Run the dev server, load an actual route in the browser, and get one [Vitest](https://vitest.dev/) test passing around the rule that finishing an action leaves the project outcome open. That's enough setup to start the first issue.

## Follow one commitment all the way through

```mermaid
flowchart TD
  accTitle: Narrowleaf's proposal workflow
  accDescr: Capture a request and clarify its outcome. Work on an action, wait for another person, or revisit a project in review. Close the project upon confirming the outcome.
  Capture["Capture Maya's request"] --> Clarify["Define outcome and next action"]
  Clarify --> Act["Review the scope"]
  Act --> Decision{"What happens next?"}
  Decision -->|Need pricing| Wait["Waiting for Alex"]
  Wait -->|Pricing arrives| Decision
  Decision -->|Ready to act| Send["Finalize and send"]
  Decision -->|Undecided| Review["Surface the project in Review"]
  Review --> Decision
  Send --> Close["Confirm the outcome and close"]
```

| Workspace | What the first version needs to do                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inbox     | Save raw text with an optional source link. Clarify it as an action, project, delegated commitment, reference, possibility, or something to discard.                             |
| Actions   | Show available next actions and what you're waiting for. Record completions, reopen actions, and identify follow-ups.                                                            |
| Projects  | Show the outcome, related actions, and outstanding promises. Leave space to incubate, cancel, or verify completion deliberately.                                                 |
| Review    | Show unprocessed captures, active outcomes without a next step, and follow-ups that have come due. Setting a finding aside for this review leaves it available for the next one. |

Give quick capture one required field. People can decide whether the thing needs a project after they've gotten it out of their heads. Reference and Someday/Maybe can be filtered views of retained records. The proposal thread can run on a responsive web app before there's a calendar, contact database, or native client.

## Make the rules testable

Write the [task contract](planning-and-task-contracts.md) around transitions that a reader can see in the app or verify in a test. Here are four I would hand to an agent.

- Completing “Review the scope” leaves “Send the revised proposal to Maya” active. An action and the outcome it supports have independent states.
- The project stays valid after its last action is completed. When it has neither an available next action nor an outstanding waiting commitment, it appears in Review.
- Completing “Follow up with Alex” leaves “Receive pricing from Alex” open. A follow-up date tells you when to reconsider the wait. A deadline tells you when a commitment is due.
- Receiving the pricing resolves the waiting record. The user can define the next action, record another wait, or leave the project in Review until they decide.

Turn the first rule into an acceptance test. Create a project with one action and no waiting commitments, mark the action complete through the public application operation, then reload the project and its review findings. The project stays active and appears in Review. Keep the original inbox text available after clarification so you can recover the source of the commitment.

An available next action keeps the project moving even if a separate promise from Alex needs attention. Put that promise in Waiting For. Its existence alone shouldn't take a useful action off the list.

## Prove it on production data shapes

Build the interaction locally, then give it a private hosted account and durable storage. Start with one [React Router 8](https://reactrouter.com/) application on [Cloudflare Workers](cloudflare-workers.md) and one [D1 database](durable-objects-and-d1.md). Use route loaders for reads and actions for writes. Put operations such as capture, clarify, and complete in a small server-side domain layer. Later, [an MCP tool](deploying-an-mcp-server-with-oauth.md) can call the same operation under a separate authorization boundary.

| Risk                                | Proof for the first hosted pilot                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A slow or interrupted save          | The UI keeps the entered text and shows that the save is unconfirmed. A reload after an acknowledged save shows the saved record.                          |
| A response gets lost                | Retrying the same operation returns the same result without creating another project. Two intentional saves with the same title both succeed.              |
| Clarification fails halfway through | The source remains unprocessed and no partial action or project survives. The resulting records and processed marker commit together.                      |
| Another tab edits first             | The stale change is rejected and the newer saved version survives.                                                                                         |
| Another account asks for the record | A synthetic second tenant can neither read nor mutate it through the server.                                                                               |
| An upgrade changes the schema       | Apply it to an older fixture and complete the same flow with the original source and project links intact. Exercise a restore before depending on backups. |

When an inbox clarification makes several writes, use [D1's batch API](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) to commit them together. An update that matches zero rows can succeed at the database level. Make a failed revision check prevent all dependent writes within the same operation. Verify this with two requests against the same capture revision. One should clarify it, and the other should leave no extra project or action behind. Authorize each loader or action on the server against the signed-in account, including requests made outside the interface.

For a live smoke test, sign in with one authorized account, capture a new item, reload, clarify it, and confirm the record is still there after deployment. Use synthetic identities to prove isolation without involving anyone else's real data. The [Verification and Evidence lesson](verification-and-evidence.md#match-the-evidence-to-the-claim) covers how to keep the live check and the isolation proof attached to the candidate you shipped.

The proposal is a small feature with a demanding finish line. Once you can trust it with one real commitment, you have something worth expanding.
