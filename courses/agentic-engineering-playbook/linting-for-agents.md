---
title: Linting for Agents
description: 'Give coding agents fast, actionable diagnostics for unsafe types, forbidden dependencies, and code that is getting harder to change.'
---

An agent puts a database call in a button component. The build passes. The new behavior even works in the browser. Now every agent that reads that component has an example telling it database calls belong in buttons. I want the first change to fail with a file, a line, and the import the agent should use instead.

Start with the mistake you keep having to explain. Put the check in the repository's normal lint or type-check command so humans, agents, and [GitHub Actions](github-actions-for-agents.md) all see the same diagnostic. [The Enforcement Ladder](the-enforcement-ladder.md) covers when a convention needs that kind of enforcement.

```mermaid
flowchart LR
  accTitle: The lint feedback loop
  accDescr: A recurring mistake becomes a small executable rule. The agent uses the diagnostic to fix its edit, and CI reruns the same check.
  Mistake["Repeated review finding"] --> Rule["Small executable rule"]
  Rule --> Diagnostic["File, line, and next action"]
  Diagnostic --> Repair["Agent fixes the edit"]
  Repair --> CI["CI runs the same check"]
```

## Start with correctness

Let the formatter handle whitespace. Let the [TypeScript compiler](https://www.typescriptlang.org/tsconfig/) handle relationships between types. Turn on `strict` and evaluate `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` separately. Those two take explicit opt-in. If five booleans and two optional fields can represent a request that is loading and already failed, use a discriminated union with one state at a time.

Use [type-aware linting](https://typescript-eslint.io/getting-started/typed-linting/) for mistakes that need more context than syntax can provide. `no-floating-promises` catches an unhandled promise and `no-unsafe-assignment` catches `any` leaking into a typed value. Start with the recommended type-checked configuration, measure its runtime on your project, and use the stricter preset when the extra rules earn their keep.

Types stop at the boundary. Parse request bodies, environment variables, webhook payloads, and third-party JSON before they reach business logic. A type assertion on a network response gives the compiler a story about the data. A runtime schema checks the data. Apply the same distinction to infrastructure. A Worker can compile against a Node.js API that its runtime cannot use under the current configuration. Use [Cloudflare's compatibility documentation](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) and [generated binding types](cloudflare-wrangler.md#type-the-environment) when that's your target.

## Encode one architecture boundary

Pick a dependency direction you can explain in one sentence. For example, files in `src/domain/` can import other domain modules. They reach the database through an interface implemented in `src/infrastructure/`. An [ESLint](https://eslint.org/docs/latest/rules/) override scoped to the domain folder can enforce the direct import with [`no-restricted-imports`](https://eslint.org/docs/latest/rules/no-restricted-imports). Cover the import spellings the project actually uses, including aliases and relative paths. If you need to follow transitive paths or detect cross-package cycles, look at [dependency-cruiser](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md). A package's [`exports` field](https://nodejs.org/api/packages.html#package-entry-points) can make its public entry points explicit.

Name files after what they own. `invoice-calculation.ts`, `invoice-schema.ts`, and `invoice-repository.ts` give both you and the agent someplace to start looking. If you need to enforce a project-specific structural rule, [ast-grep](https://ast-grep.github.io/guide/project/lint-rule.html) can match parsed code. Give every such rule a passing example, a failing example, and a message that points to the approved pattern.

## Use line counts as review prompts

A long file can be hard to navigate. A short file can hide a lot of branching. Measure the thing you want to inspect, and start with warnings.

| Signal                           | Example warning | Example ceiling to evaluate | What to inspect                          |
| -------------------------------- | --------------: | --------------------------: | ---------------------------------------- |
| Lines in an ordinary source file |             200 |                         400 | Responsibilities and public API          |
| Lines in a function              |              40 |                          80 | Whether it does several jobs             |
| Lines in a component             |             250 |                         500 | Rendering, state, and side effects       |
| Lines in a test file             |             300 |                         600 | Independent features sharing one fixture |
| Cyclomatic complexity            |               8 |                          15 | Branching and error paths                |
| Nested block depth               |               3 |                           5 | Whether the main path is legible         |

These are starting points from the research, and I'd collect the warning counts before setting a ceiling. ESLint's [`max-lines`](https://eslint.org/docs/latest/rules/max-lines), [`max-lines-per-function`](https://eslint.org/docs/latest/rules/max-lines-per-function), and [`complexity`](https://eslint.org/docs/latest/rules/complexity) each take one active threshold and severity for a matching file. Use overrides for different file types or change the severity when you're ready to enforce the rule. Keep generated code, snapshots, and declarative data out of ordinary source budgets when their size says little about maintenance.

When a file goes over budget, look for a responsibility you can name and test on its own. An invoice calculation is a decent candidate. A file called `invoice-helpers-2.ts` is a sign the line counter won.

## Keep tests and interface checks honest

Use the [Svelte ESLint plugin](https://github.com/sveltejs/eslint-plugin-svelte) with compiler diagnostics for Svelte. Use [React's Hooks rules](https://react.dev/reference/eslint-plugin-react-hooks) for React. Where the project has a design system, a restricted import can point people and agents to the approved component instead of a second button library. Compiler accessibility diagnostics and [axe](https://github.com/dequelabs/axe-core) catch some classes of problems. Review [rendered evidence](verification-and-evidence.md#match-the-evidence-to-the-claim) for layout and interaction.

Type-check test code. In [Vitest](https://vitest.dev/), make assertions about behavior and await asynchronous work. With [Playwright](https://playwright.dev/docs/best-practices), use role or label locators and assertions that wait for a meaningful condition. Keep fixtures deterministic and isolated. Treat a new `.only`, an unexplained `.skip`, a larger timeout, or a rewritten baseline as a change to the evidence. Require a reason and review for intentional suppressions, and use [`ban-ts-comment`](https://typescript-eslint.io/rules/ban-ts-comment/) to make TypeScript exceptions explicit. An intentional negative type test is a good use for a described `@ts-expect-error`.

## Adopt one rule at a time

Start with the correctness rules and one agreed import boundary. Run size and complexity rules as a report or warnings. Try [Knip](https://knip.dev/guides/handling-issues) on a small package and confirm it understands entry points, framework routes, scripts, and dynamic loading before deleting anything it calls unused. Treat duplication reports as a prompt to read the code. Two similar functions can change for different reasons.

Pick one finding and make a minimal violating edit in a disposable [worktree](worktrees.md). Run the normal project command, confirm it fails at the intended location, correct the edit, and run again. If the rule goes into CI, verify the same two outcomes there. On an existing codebase, record the baseline and prevent new violations while you pay down the old ones. Give every new rule an owner and a review point. The agent should be able to fix a real mistake from the output without asking you what it meant.
