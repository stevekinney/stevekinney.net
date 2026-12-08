---
title: Linting for Agents
description: 'Give coding agents fast, actionable diagnostics for unsafe types, forbidden dependencies, and code that is getting harder to change.'
---

An agent puts a database call in a button component. The build passes. The new behavior even works in the browser. Now every agent that reads that component has an example telling it database calls belong in buttons. I want the first change to fail with a file, a line, and the import the agent should use instead.

Start with the mistake you keep having to explain. Put the check in the repository's normal lint or type-check command so humans, agents, and [GitHub Actions](github-actions-for-agents.md) all see the same diagnostic. [The Enforcement Ladder](the-enforcement-ladder.md) covers when a convention needs that kind of enforcement.

![A line of five steps. A repeated review finding becomes a small executable rule. The rule produces a diagnostic with a file, a line, and the next action, shown in red as the point of the lesson. The agent uses it to fix its edit, and CI runs the same check. A bracket under the rule and the diagnostic marks them as living in one normal lint or type-check command.](assets/linting-for-agents-feedback-loop.svg)

## Start with correctness

Let the formatter handle whitespace. Let the [TypeScript compiler](https://www.typescriptlang.org/tsconfig/) handle relationships between types. Turn on `strict` and evaluate `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` separately. Those two take explicit opt-in. If five booleans and two optional fields can represent a request that is loading and already failed, use a discriminated union with one state at a time.

Use [type-aware linting](https://typescript-eslint.io/getting-started/typed-linting/) for mistakes that need more context than syntax can provide. `no-floating-promises` catches an unhandled promise and `no-unsafe-assignment` catches `any` leaking into a typed value. Start with the recommended type-checked configuration, measure its runtime on your project, and use the stricter preset when the extra rules earn their keep.

Types stop at the boundary. Parse request bodies, environment variables, webhook payloads, and third-party JSON before they reach business logic. A type assertion on a network response gives the compiler a story about the data. A runtime schema checks the data. Apply the same distinction to infrastructure. A Worker can compile against a Node.js API that its runtime cannot use under the current configuration. Use [Cloudflare's compatibility documentation](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) and [generated binding types](cloudflare-wrangler.md#type-the-environment) when that's your target.

![Four stacked rows pair a check with what it handles. The formatter handles whitespace. The TypeScript compiler handles relationships between types. Type-aware linting catches an unhandled promise or any leaking into a typed value. A red line labeled types stop at the boundary separates those three from the last row, the runtime schema, which checks whether the data really matches its type.](assets/linting-for-agents-which-layer.svg)

## Encode one architecture boundary

Pick a dependency direction you can explain in one sentence. For example, files in `src/domain/` can import other domain modules. They reach the database through an interface implemented in `src/infrastructure/`. An [ESLint](https://eslint.org/docs/latest/rules/) override scoped to the domain folder can enforce the direct import with [`no-restricted-imports`](https://eslint.org/docs/latest/rules/no-restricted-imports). Cover the import spellings the project actually uses, including aliases and relative paths. If you need to follow transitive paths or detect cross-package cycles, look at [dependency-cruiser](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md). A package's [`exports` field](https://nodejs.org/api/packages.html#package-entry-points) can make its public entry points explicit.

Name files after what they own. `invoice-calculation.ts`, `invoice-schema.ts`, and `invoice-repository.ts` give both you and the agent someplace to start looking. If you need to enforce a project-specific structural rule, [ast-grep](https://ast-grep.github.io/guide/project/lint-rule.html) can match parsed code. Give every such rule a passing example, a failing example, and a message that points to the approved pattern.

## Use line counts as review prompts

A long file can be hard to navigate. A short file can hide a lot of branching. Start with warnings and inspect what they surface. [Lint Rules for Agent-Edited Code](lint-rules-for-agent-edited-code.md) has starting budgets, a working flat configuration, and ways to test or narrow each rule.

When a file goes over budget, look for a responsibility you can name and test on its own. An invoice calculation is a decent candidate. A file called `invoice-helpers-2.ts` is a sign the line counter won.

## Keep tests and interface checks honest

Use [React's Hooks rules](https://react.dev/reference/eslint-plugin-react-hooks) for React Router 8 components. Add framework-specific type checks for loaders, actions, and route modules. Where the project has a design system, a restricted import can point people and agents to the approved component instead of a second button library. Give agents named tokens for shared values such as color and spacing. The [Design Tokens Community Group](https://www.designtokens.org/) defines a JSON format for sharing those values across design tools and code. Compiler accessibility diagnostics and [axe](https://github.com/dequelabs/axe-core) catch some classes of problems. Review [rendered evidence](verification-and-evidence.md#match-the-evidence-to-the-claim) for layout and interaction.

Type-check test code. In [Vitest](https://vitest.dev/), make assertions about behavior and await asynchronous work. With [Playwright](https://playwright.dev/docs/best-practices), use role or label locators and assertions that wait for a meaningful condition. Keep fixtures deterministic and isolated. Treat a new `.only`, an unexplained `.skip`, a larger timeout, or a rewritten baseline as a change to the evidence. Require a reason and review for intentional suppressions, and use [`ban-ts-comment`](https://typescript-eslint.io/rules/ban-ts-comment/) to make TypeScript exceptions explicit. An intentional negative type test is a good use for a described `@ts-expect-error`.

## Rules worth adding for Narrowleaf

Four mistakes are easy for an agent to make while building Narrowleaf. Each one gets a rule that fails with a message the agent can act on. You'll have met the symptoms of the first three in the [persistence check](persistence-check.md#catch-the-mistake-earlier).

- **Only one module talks to the task store**: The mistake: a route file reads and writes the store directly, so ownership rules get copied, then drift. The rule: a `no-restricted-imports` override on route files with a `patterns` entry whose `group` names the store module and whose `message` names the task-operations module to import instead. The agent sees the import line and that message.
- **A write that is never awaited**: The mistake: the save starts, the screen updates, and the reload beats the write. The rule: [`@typescript-eslint/no-floating-promises`](https://typescript-eslint.io/rules/no-floating-promises/), part of the type-checked recommended preset. The agent sees the offending statement. It also passes a `void`, because `ignoreVoid` defaults to on, so review any new `void` in front of a write.
- **An owner built from a raw request string**: The mistake: a handler takes the owner from a form field or a header and passes the string along. The type: a branded owner type that only the owner resolver can produce, with every task operation taking that type instead of `string`. The agent sees a compile error at the call: an argument of type `string` is not assignable to the owner type. The compiler refuses it everywhere, so no lint rule is needed. [The Enforcement Ladder](the-enforcement-ladder.md) covers when a rule needs to sit lower.
- **The old load-context pattern**: The mistake: older React Router guides, and Cloudflare's own framework guide, read bindings from `context.cloudflare.env`. React Router 8 removed that plain-object context. The rule: [`no-restricted-syntax`](https://eslint.org/docs/latest/rules/no-restricted-syntax) with an object entry whose `selector` is `MemberExpression[object.name='context'][property.name='cloudflare']` and whose `message` says to import `env` from `cloudflare:workers`.

> [!NOTE] Cloudflare-specific: reading bindings
> The last rule exists because Workers hand your code its bindings through `env`. On a hosted Node.js server the same rule would point at wherever your configuration module lives, and the old pattern is whatever your framework used to pass request context.

## Adopt one rule at a time

Start with the correctness rules and one agreed import boundary. Run size and complexity rules as a report or warnings. Try [Knip](https://knip.dev/guides/handling-issues) on a small package and confirm it understands entry points, framework routes, scripts, and dynamic loading before deleting anything it calls unused. Treat duplication reports as a prompt to read the code. Two similar functions can change for different reasons.

Pick one finding and make a minimal violating edit on a disposable branch. Run the normal project command, confirm it fails at the intended location, correct the edit, and run again. If the rule goes into CI, verify the same two outcomes there. On an existing codebase, record the baseline and prevent new violations while you pay down the old ones. Give every new rule an owner and a review point. The agent should be able to fix a real mistake from the output without asking you what it meant.
