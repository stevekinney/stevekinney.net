---
title: Jev
description: 'Jev answers typed questions with a choice, a score, a probability, or a box, never text. Setup, good questions, shadow rollouts, and known weaknesses.'
---

Most of what a coding agent does is not writing. It's deciding. Which skill applies? Is this command safe? Is the work verified? Should we compact now? Today we make those calls by asking a large model to write a paragraph and then hoping the answer parses. That's slow, expensive, and a little silly for a question with three possible answers.

**Jev** is TypeSafe AI's first "System One" model, [launched September 15, 2026](https://typesafe.ai/blog/introducing-system-one-models-and-jev). "System One" borrows from Kahneman's fast, intuitive System 1 thinking, and TypeSafe uses the term for models that make quick, structured decisions instead of generating text. Jev never writes text or code. You give it state and typed questions, and it returns choices, scores, or yes-probabilities. The probabilities are calibrated, meaning the stated number should match how often it's right.

The short version: the LLM writes, Jev decides, and code acts.

## The four question types

- **Choice**: Picks one option, out of up to 255.
- **Score**: Places the state on an ordered rubric of 2 to 10 levels.
- **Noul**: A yes/no question. It returns the probability of yes, from 0 to 1.
- **Box**: Finds where something is in an image and returns the four edges of a bounding box. It arrived with Jev 1.14.

## Pricing and limits

It costs $0.042 per million input tokens, and output tokens are free. Calls take 70 to 500 milliseconds. A request can be up to 64,000 tokens, with the state plus any single question capped at 32,000. An opt-in long-context header raises both limits to 262k, but Jev gets slower and may get less accurate as the request grows. It reads text and PNG or JPEG images, but not audio or video, and it's strongest in English.

Those numbers are as of December 2026. The shape matters more than the digits: a call is cheap and fast enough to sit inside the loop.

## Where Jev fits in agentic coding

It's not a coding model, and no setting turns your agent into a "Jev agent." You use it in one of two ways. Your agent can build apps that call Jev. Or Jev can sit inside the agent's own harness through hooks (scripts the harness runs at lifecycle events), gateways (proxies between your agent and the model providers), or plugins.

Inside the harness, the decision points look like this, in loop order:

1. Routing a request to a model or agent.
2. Picking a skill and a subset of tools.
3. Gating each tool call before it runs, through the `PreToolUse` [hook](hooks.md) event, which can block the call.
4. Screening tool output for injected instructions. That's a cheap first-pass signal, not a security boundary, because injected text can steer Jev too. [Best practices](#best-practices) pairs it with a hard check so Jev can raise the risk level but never lower it.
5. Deciding when to compact, meaning summarize the conversation to free up context. See [Managing a Long Session](managing-a-long-session.md).
6. Checking that the work is verified before the agent stops.

![Six equal cards in two rows of three, numbered in loop order. One routes the request, two picks a skill and tools, three gates each tool call through the PreToolUse hook, four screens tool output, five decides when to compact, and six checks that work is verified before the agent stops. Step three carries a PreToolUse chip.](assets/jev-decision-points.svg)

It's only worth asking Jev when you can name the possible answers _before_ the call. If you can't list the options, you want a model that writes, not one that picks.

## Setting up Jev

There are three ways in:

- The TypeSafe API, with `TYPESAFE_API_KEY`.
- [Vercel AI Gateway](https://vercel.com/ai-gateway), as `typesafe-ai/jev` through `experimental_decide`.
- [OpenRouter](https://openrouter.ai).

Install [TypeSafe's agent skill](https://docs.typesafe.ai/agent-skill) so Claude Code writes integrations against the _real_ API instead of guessing. ([Skills](skills.md) are packaged instructions an agent loads on demand.)

```bash
claude plugin marketplace add typesafe-ai/skills
claude plugin install typesafe@typesafe-ai
```

Once you've tuned your thresholds, the confidence or probability cutoffs that decide when your code acts on an answer, pin the versioned model ID you tuned against (`jev-1.14.0` is current as of December 2026) instead of the `jev-latest` alias, and log the model version each response reports. Then a silent model update can't change your behavior without you noticing.

Community projects like jev-gateway, jev-kit, and jev-for-all are all unofficial and only a few months old. Vet them before you install anything.

Jev is cheap enough that the temptation is to wire it in everywhere on day one. Resist that. Any classifier is wrong some of the time, and it's your job to decide what a wrong answer costs.

## Best practices

- **Questions**: Give every option a distinct description, include the full list plus an "other" escape hatch, and say _exactly_ what you mean. Jev reads literally.
- **State**: Send evidence rather than summaries, filter out irrelevant detail, and redact secrets before anything gets sent.
- **Batching**: Ask every question that shares the same state in one call: one request, not a fan-out. [Published runs](https://docs.typesafe.ai/cookbooks/parallel_questions) report it about 12 times cheaper and 12 times faster than separate calls.
- **Thresholds**: Set them per action, based on what a wrong answer would cost. One number for everything doesn't work.
- **Rollout**: Go in this order. Shadow (run Jev alongside the real decision and only record what it would have said), label (check those answers against the truth), set thresholds, add a fallback, enforce, and then monitor.
- **Failure modes**: Jev's judgments should fail _open_, so a timeout or low confidence changes nothing. Hard safety checks, like regular expressions and allowlists, should fail _closed_. Combine them as `max(floor, jev)`: the hard check sets the floor, and Jev can raise risk above it but never lower it. If the regex says medium and Jev says high, the answer is high. If Jev says low, it stays medium.

## Anti-patterns

- **Treating Jev's pick as permission to act**: Choosing an action is not authorization.
- **Using the confidence threshold as your safety net**: Confidence is a signal, not a wall.
- **Asking it to do math, counting, or date comparisons**: Do those in code. And don't ask it to write anything.
- **Stale options and bloated state**: Keeping one fixed option list for a whole run, or passing the whole transcript as state.
- **Measuring cost per call**: Measure cost per completed task instead. See [Measuring whether it works](why-systems.md#measuring-whether-it-works).
- **Believing it "can't hallucinate"**: Its output always has the right _type_. It can still be confidently wrong.

## Known weaknesses

TypeSafe's own list of Jev's jagged edges:

- It reads questions literally and struggles with indirection and double negatives.
- It's bad at numbers, dates, and values like hex or RGB colors.
- Accuracy drops when the state is padded with irrelevant detail.
- It doesn't treat adversarial content as hostile, so injected instructions can steer it. (That's [prompt injection](the-enforcement-ladder.md#blast-radius), and it applies to Jev too.)
- It sometimes leans toward the first option in a list. Shuffle the option order and check that the answer holds.

## Advanced techniques

- **Compaction decisions**: After each turn, ask four questions in one call: Did the request switch gears? Did the last turn finish a unit of work? How much of the earlier work does the next step need? Is the agent in the middle of a multi-step edit? Context size stays in code, and code decides when to compact.
- **Cheap reads**: Jev answers a question _about_ a file so the agent never loads it. [One published run](https://github.com/disler/ten-levels-of-jev) was 187 times cheaper than an expensive model reading the same file.
- **Files at scale**: Glob (match file names by pattern), prune in code, judge every file in parallel, then open only the match.
- **Skill routing**: Two calls pick at most one skill. The first ranks the candidates, and the second re-checks the top few. In [TypeSafe's test](https://docs.typesafe.ai/cookbooks/skill_suggestion), wrong skill loads dropped from 15.7% to 7.9%.
- **Cascades**: A cheap model drafts, Jev checks each part, and the work goes to an expensive model only if a flag fires.
- **Tier guard**: Block dispatches that send a [subagent](subagents.md), a helper agent with its own fresh context, to a model tier well above what the task needs.
- **Agentic Jev**: Give the agent an `ask_jev` tool and let it write its own questions.
- **Observability**: Rerun questions and shuffle the option order to check consistency, and record a receipt for every decision.

## Screen a ticket before the gates

When we take on a ticket, two questions come up before anyone builds. Does the draft meet our [Definition of Ready](planning-and-task-contracts.md#decide-when-an-issue-is-ready)? And has the code moved under it since it was groomed? Jev can screen both. Jev screens, and the gates decide.

Here's the split. Jev answers small yes-or-no questions about the ticket, and code turns the answers into an outcome. The two gates from [Build a grooming skill and a reviewer](planning-and-task-contracts.md#build-a-grooming-skill-and-a-reviewer), the structure script and the `ready-reviewer` subagent, still decide Ready, and then you do. A yes from Jev never moves an issue. The screen is there so you don't spend a reviewer on a draft with an obvious hole, and so a Ready ticket whose code moved gets noticed.

If you don't have a TypeSafe key, skip this section. You lose nothing the gates need.

### The ready screen

Run it on a draft before the reviewer. The state is the ticket's seven fields as named fields, `ticket.caller` through `ticket.delivery_boundary`, and one request asks seven Noul questions, one per field. Each asks something a person could judge at a glance, phrased so yes is the good answer, with a line for what yes and no look like. They're written out once, in the prompt below.

Code holds the decision. A probability of 0.7 or more reads as yes, 0.3 or less as no, and anything between is unsettled.

| Outcome     | Condition                                                       | Exit code |
| ----------- | --------------------------------------------------------------- | --------- |
| Passed      | Every answer is yes                                             | 0         |
| Fix first   | At least one answer is no                                       | 1         |
| Unsettled   | No answer is no, and at least one is unsettled                  | 2         |
| Call failed | No key, a network error, an error response, or a missing answer | 3         |

Passed means run both gates. Fix first means fix the named field before a reviewer sees it. Unsettled means let the reviewer look, and tell it which field. A failed call is never a no. It's an error, and you run the gates exactly as you would have without Jev. The weak draft from the grooming section should stop at fix first, with at least its witness ("None.") and its boundary ("Saving works.") named.

### The staleness screen

Run this one at the claim, or whenever `main` moves under a Ready ticket. Git computes what changed, with the comparison [the recheck at the claim](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim) uses, minus `--stat`: `git diff <anchor>..origin/main -- <paths>`. If the diff is empty, code says unaffected and Jev is never called. Don't ask a model what git already knows.

Otherwise the state is the ticket's fields plus the diff, and three Nouls ask whether the diff changes the code `ticket.check` exercises, whether it changes what a person would observe in `ticket.expected_observation`, and whether it leaves behavior the same. The ticket needs a recheck unless the first two are no and the third is yes.

This screen leans toward the recheck. An unsettled answer asks for one, and so does a failed call. That's the [Thresholds](#best-practices) bullet at work: a wrong "fine" costs a build against a stale plan, and a wrong "recheck" costs a few minutes. It doesn't contradict the Failure modes bullet, either. Without Jev, every non-empty diff gets a recheck. Jev can only waive it when it's confident, so a failed call changes nothing and the default stands.

The [Change A and Change B table](planning-and-task-contracts.md#record-the-anchor-commit) is the worked example. Change A adds a comment and leaves the save function and its test alone. Change B points the save action at a different storage implementation while the check still relies on the old call. One yes on the first two questions is enough to send the issue back for a recheck.

I tried both on a small rehearsal fixture with `jev-1.14.0`. For Change A, the three yes probabilities were 0.12, 0.07, and 0.91. It exited 0. For Change B, they were 0.82, 0.65, and 0.03. It exited 1 and asked for a recheck. The middle answer was unsettled even though Alex's expectation hadn't changed. The changed save path was enough to make the call.

### Mark it in Linear

Create an [issue label](https://linear.app/docs/issue-properties-home) called "Needs recheck." In Views, make a new [issue view](https://linear.app/docs/custom-views) and apply both filters: status is Ready and label includes Needs recheck. Save it as "Ready issues to recheck." Open it before choosing your next ticket.

The label and view setup comes from the documentation. The screen itself was tested without a Linear project.

When the staleness screen asks for a recheck, the coordinating session adds the label and a comment with the receipt: the model version the response reports, each question's probability, and the commit range. Then a reviewer does the real recheck and sorts the plan into [the three piles](handing-off-a-ready-issue.md#recheck-the-plan-at-the-claim), and the session that posts the recheck's comment removes the label in the same step. Jev never edits the description and never changes a status. The script never touches Linear at all.

### Write the screen

Ask the agent for the script. The questions are in the prompt, so the wording lives here and the script can't drift from it.

```text
Add .claude/skills/groom-workshop-issue/scripts/screen-ticket.ts beside
check-structure.ts, with no new dependency. Node.js 24 runs it directly; use
the global fetch. Read TypeSafe's documentation for the System One request and
response shape instead of guessing it, and send the model ID jev-1.14.0, not
jev-latest. Read the key from TYPESAFE_API_KEY and never print it.

Parse the draft with the same seven labels as check-structure.ts, where an
indented line continues the field above it. The state is { ticket: { caller,
starting_state, user_action, expected_observation, check, failure_witness,
delivery_boundary } }. Put every question and both thresholds in one exported
object at the top of the file. Each subcommand asks its Noul questions in one
request, each with instructions and yes and no criteria:

ready <draft file>
- caller: Does `ticket.caller` name a specific person or role who performs the
  action? Yes: Alex, the seeded development user. No: "a user" or "someone."
- starting_state: Does `ticket.starting_state` describe a state someone could
  set up and confirm before the action? Yes: an empty Inbox. No: "the usual
  data."
- user_action: Does `ticket.user_action` give steps a person could follow
  without making a choice the ticket leaves open? Yes: each step says what to
  do and with what. No: "add some tasks," where the person picks which.
- expected_observation: Does `ticket.expected_observation` describe something
  a person could see or measure after the action? Yes: a row, a count, a
  message. No: "it works as expected."
- check: Does `ticket.check` produce the result by performing
  `ticket.user_action` from `ticket.starting_state`? Yes: it starts from the
  starting state and walks the action. No: the result is in place before the
  check starts, such as a task seeded into the store before the app opens.
- failure_witness: Does `ticket.failure_witness` describe a wrong
  implementation and what the check shows against it? Yes: a control that
  works with a click and is skipped by Tab, caught by the keyboard walk. No:
  "None."
- delivery_boundary: Does `ticket.delivery_boundary` name at least one thing
  this ticket leaves out? Yes: "Storage and deployment are separate work." No:
  a goal with nothing excluded, such as "Saving works."

0.7 or more is yes, 0.3 or less is no, anything between is unsettled. Exit 0
when all are yes; 1 when any is no, naming those fields; 2 when none is no and
some are unsettled, naming those; 3 when the call fails: no key, a network
error, a non-2xx response, or an answer without its noul number.

stale <draft file> <anchor> <path>...
Run git diff <anchor>..origin/main -- <paths>, without fetching. If it is
empty, print "unaffected" and exit 0 without the key or a call. Otherwise add
the diff to the state as diff and ask:
- check_code: Does `diff` change code that `ticket.check` exercises? Yes: a
  changed save function, or a test that now mocks a different call. No: every
  changed line is outside what the check runs.
- observation: Does `diff` change what a person would observe in
  `ticket.expected_observation`? Yes: different text, count, or layout. No:
  everything the observation names looks the same.
- behavior_same: Does `diff` leave the program's behavior the same? Yes: only
  comments, formatting, and renames. No: the code now does something
  different, such as calling another storage implementation.
Exit 0 only when check_code and observation are no and behavior_same is yes.
Otherwise print "recheck": exit 1 when an answer settles it, 2 when it is
unsettled, 3 when the call fails. Print the commit range.

Both: print the model version from the response with each probability.
--show-request prints the exact request body, without the key, and makes no
call. Run ready --show-request on a draft and show me the body.
```

Then the two commands, from the first ticket's draft and its paths:

```sh
node .claude/skills/groom-workshop-issue/scripts/screen-ticket.ts ready draft.txt
node .claude/skills/groom-workshop-issue/scripts/screen-ticket.ts stale draft.txt <anchor> app/routes.ts app/components
```

## Triage a Linear intake queue

This is a third use in the Narrowleaf workshop, and like the two screens above, it's optional and bounded. The [Linear project](planning-and-task-contracts.md#set-up-the-linear-project) has an intake queue for unsorted requests, and each request needs a few quick calls before anyone reads it closely.

Ask about one incoming request at a time. The state is the request's text plus the team's label list. The questions are ones you can enumerate before the call, in one batch:

- **Choice**: Which label fits? Give every label a distinct description, and include "other".
- **Noul**: Does the request name a caller and something observable? Is it a duplicate of an issue in the list you pass in?

Record the answers as a comment on the issue, with the model version and the probabilities, so a person reading the queue sees a suggestion with its evidence. Then a person decides: accepts, declines, or sends it back with a question. Jev's pick is not permission to act, and it never moves an issue to Ready. [Ready](planning-and-task-contracts.md#decide-when-an-issue-is-ready) is the reviewer's call and then yours.

Keep scope decisions out of it. "Should the first release include sign-in?" is a product choice, and Jev can only raise a flag on it. Start in shadow mode: record what it would have said for a batch of real requests, compare against what you decided, and only then let the comment show up in the queue. A timeout or low confidence should change nothing.

## Where to start

Pick one frequent, reversible decision. A Bash command gate is a good candidate. Run it in shadow mode behind a `PreToolUse` [hook](hooks.md) that fails open, calibrate on labeled cases, and _then_ enforce. Only then move on to the next decision.

## Check the numbers yourself

Most of the speed and cost figures above come from TypeSafe or the authors themselves. In [independent tests](https://dev.to/gde/jev-after-eight-days-of-independent-tests-level-with-mid-price-llms-behind-the-frontier-1kln), Jev trailed frontier models: 72.5% accuracy versus 84.0% for Claude Fable 5.1 and 79.0% for GPT-6 Astra in one 200-item, six-model comparison. In [a separate set of writing checks](https://www.firecrawl.dev/blog/what-is-jev), Jev caught six of seven planted defects where Claude Fable 5.1 caught all seven.

Jev is for the decisions you can enumerate. Treat it as a fast, cheap first opinion, and keep the final say with a human or a deterministic check you trust more.
