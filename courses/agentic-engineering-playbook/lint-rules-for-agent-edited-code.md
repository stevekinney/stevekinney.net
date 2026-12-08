---
title: Lint Rules for Agent-Edited Code
description: 'Configure practical rules for file size, branching, names, imports, types, and test integrity, with starting thresholds and trade-offs.'
---

An agent runs into a 700-line inbox component and gives you `inbox-2.tsx`. Now you have two places to look for the same behavior. I'd ask what made the original file hard to change, then give the agent a rule that explains what to do when it hits that problem again.

Use this as a reference when you set up a project or when you catch yourself writing the same review comment. Start with [Linting for Agents](linting-for-agents.md) for the feedback loop. The thresholds here are starting points. An application with long declarative route tables and one with hand-written state machines should get different budgets.

## File size and complexity

Each [ESLint rule](https://eslint.org/docs/latest/rules/) has one severity and threshold for a given file. Read the two numbers below as a place to start warning and a ceiling to evaluate later. Start with the warning, read a sample of actual findings, and raise the severity when the rule reliably points to a change worth making.

| Rule or signal                                                                          | Warn / evaluate as a ceiling | Why it helps, and what to tune                                                                                                                                     |
| --------------------------------------------------------------------------------------- | ---------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`max-lines`](https://eslint.org/docs/latest/rules/max-lines) for ordinary source       |                    200 / 400 | A shorter file is easier to scan. Split at a responsibility you can name. Exclude generated files and consider a separate budget for long declarative tables.      |
| `max-lines` for components                                                              |                    250 / 500 | Components mix markup with logic. Change the budget by file pattern.                                                                                               |
| `max-lines` for test files                                                              |                    300 / 600 | Tests often have long fixtures. Change the budget by file pattern, and watch for a fixture that couples unrelated behaviors.                                       |
| [`max-lines-per-function`](https://eslint.org/docs/latest/rules/max-lines-per-function) |                      40 / 80 | Long functions are often doing several jobs. A readable, linear transform can justify more room. Count or ignore comments and blank lines consistently.            |
| [`complexity`](https://eslint.org/docs/latest/rules/complexity)                         |                       8 / 15 | More branches mean more paths to understand and test. Decide how to count switches before setting the limit. Splitting one state machine can hide its transitions. |
| [`max-depth`](https://eslint.org/docs/latest/rules/max-depth)                           |                        3 / 5 | Deep blocks hide the normal path. A guard clause can help. Inspect parsers or state machines before forcing them into smaller functions.                           |
| [`max-nested-callbacks`](https://eslint.org/docs/latest/rules/max-nested-callbacks)     |                        2 / 4 | Nested callbacks bury control flow. Start with application code. Test fixtures and declarative transformations may need different treatment.                       |
| [`max-params`](https://typescript-eslint.io/rules/max-params/)                          |                        3 / 5 | Long positional calls are easy to get wrong. Use a named options object when callers need it. A wrapper object for three obvious arguments adds ceremony.          |
| [`max-statements`](https://eslint.org/docs/latest/rules/max-statements)                 |                      20 / 40 | Useful when verbose orchestration is the problem. Try it in place of a function line budget before enforcing both.                                                 |
| [`sonarjs/cognitive-complexity`](https://github.com/SonarSource/SonarJS)                |                      10 / 20 | A separate analyzer scores how hard branching is to follow. Try it on files reviewers find confusing and check whether it tells you more than branch counts do.    |

A complexity warning in an inbox action might tell you to pull out input parsing or separate a database write from a decision about what to save. It probably doesn't tell you to split the action into five unnamed callbacks. Avoid requiring brevity when the code needs to make an important rule visible.

## Filenames, casing, and discoverability

| Check                                                                                                                                             | How I'd use it                                                                                                                                                                        | Where it gets in the way                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`check-file/filename-naming-convention`](https://github.com/dukeluo/eslint-plugin-check-file/blob/main/docs/rules/filename-naming-convention.md) | Use kebab-case for ordinary source files so a reader can guess the path. Keep conventions consistent across a package.                                                                | Route names, framework files, and declarations can have required punctuation. Scope exceptions to the paths that need them.                             |
| [`check-file/filename-blocklist`](https://github.com/dukeluo/eslint-plugin-check-file/blob/main/docs/rules/filename-blocklist.md)                 | Block copy-like suffixes such as `-2.tsx` and names the team uses for abandoned attempts. Tell the reader to update the existing implementation or name a separate responsibility.    | Numbered fixtures, protocol versions, and migrations can use meaningful numbers. Start in authored application code and choose the narrowest pattern.   |
| [`@typescript-eslint/naming-convention`](https://typescript-eslint.io/rules/naming-convention/)                                                   | Enforce PascalCase for type-like declarations and camelCase for ordinary variables where your project agrees. Add selectors for constants only if there is an established convention. | API payload keys and destructured third-party properties may carry external casing. Prefer targeted exceptions over a rewrite of the boundary contract. |
| [`check-file/no-index`](https://github.com/dukeluo/eslint-plugin-check-file/blob/main/docs/rules/no-index.md)                                     | Consider it in a folder where agents keep creating anonymous forwarding files. A direct import can tell readers where the behavior lives.                                             | A package entry point or a framework route can have a real reason to be an index. Leave those paths alone.                                              |

### Try a flat configuration

Add these entries to your existing [flat configuration](https://eslint.org/docs/latest/use/configure/configuration-files). For this example, install the dependencies with `pnpm add -D eslint typescript @typescript-eslint/parser @typescript-eslint/eslint-plugin eslint-plugin-check-file`. Assume an ESM `eslint.config.js`, an `app/` directory, and a project that keeps authored components under `app/components/`. Match the paths to your repository. The last two entries narrow the filename rules and change the size budget for components.

```js
import parser from '@typescript-eslint/parser';
import typescript from '@typescript-eslint/eslint-plugin';
import checkFile from 'eslint-plugin-check-file';

export default [
  {
    files: ['app/**/*.{ts,tsx}'],
    ignores: ['app/generated/**'],
    languageOptions: { parser },
    plugins: { '@typescript-eslint': typescript },
    rules: {
      'max-lines': ['warn', { max: 200, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['warn', { max: 40, skipBlankLines: true, skipComments: true }],
      complexity: ['warn', 8],
      'max-depth': ['warn', 3],
      '@typescript-eslint/naming-convention': [
        'warn',
        { selector: 'typeLike', format: ['PascalCase'] },
      ],
    },
  },
  {
    files: ['app/{components,domain}/**/*.{ts,tsx}'],
    ignores: ['**/*.d.ts'],
    plugins: { 'check-file': checkFile },
    rules: {
      'check-file/filename-naming-convention': [
        'error',
        { '**/*.{ts,tsx}': 'KEBAB_CASE' },
        { ignoreMiddleExtensions: true },
      ],
      'check-file/filename-blocklist': [
        'error',
        { '**/*-+([0-9]).{ts,tsx}': '' },
        {
          errorMessage:
            'Rename "{{ target }}" for its responsibility, or update the existing file.',
        },
      ],
    },
  },
  {
    files: ['app/components/**/*.tsx'],
    rules: {
      'max-lines': ['warn', { max: 250, skipBlankLines: true, skipComments: true }],
    },
  },
];
```

Create `app/components/inbox-2.tsx` in a disposable checkout and run `pnpm exec eslint app/components/inbox-2.tsx`. It should fail with the filename diagnostic. Rename it to `inbox-empty-state.tsx` and run the same check on the renamed file. Try an uppercase filename separately, then run `pnpm exec eslint --print-config app/components/inbox-empty-state.tsx` to see which entries applied. A naming rule that never sees your actual route and component paths is easy to mistake for a working rule.

## Types and runtime boundaries

Type checks come first. Turn on [TypeScript's `strict`](https://www.typescriptlang.org/tsconfig/#strict). Try `noUncheckedIndexedAccess` for lookups that may miss, `exactOptionalPropertyTypes` when absence and explicit `undefined` mean different things, and `noImplicitReturns` for functions whose branches can fall through. Apply the options one at a time in an established project. A pile of assertions added to quiet the compiler defeats the exercise.

Enable [typescript-eslint's type-checked configuration](https://typescript-eslint.io/getting-started/typed-linting/) with `parserOptions.projectService: true` where files are covered by a TSConfig. Measure how long the normal lint command takes before widening it. For a focused start:

| Rule                                                                                                                                                                                | What it protects                                                                                                                | How to tune it                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`no-floating-promises`](https://typescript-eslint.io/rules/no-floating-promises/) and [`no-misused-promises`](https://typescript-eslint.io/rules/no-misused-promises/)             | An action can report success before a write finishes, or send a promise where a callback expects a plain return.                | Where background work is deliberate, handle failure explicitly and use the runtime's supported mechanism. Review the rule's handling of intentional `void` expressions. |
| [`no-explicit-any`](https://typescript-eslint.io/rules/no-explicit-any/) and [`no-unsafe-assignment`](https://typescript-eslint.io/rules/no-unsafe-assignment/)                     | Stop an unchecked value from spreading through the application. The assignment rule can catch `any` arriving from a dependency. | Keep unavoidable interop narrow. Use `unknown` at the boundary and narrow or parse it before use.                                                                       |
| [`no-unsafe-type-assertion`](https://typescript-eslint.io/rules/no-unsafe-type-assertion/) and [`no-non-null-assertion`](https://typescript-eslint.io/rules/no-non-null-assertion/) | Catch ways to silence a type error without proving the underlying assumption.                                                   | Expect findings in old adapters and fixtures. An explicit check belongs at the point where the value enters the application.                                            |
| [`switch-exhaustiveness-check`](https://typescript-eslint.io/rules/switch-exhaustiveness-check/)                                                                                    | A new state such as `waiting` can break a renderer or transition function without touching it.                                  | Configure how default branches count. Parse unknown input before switching on a closed union.                                                                           |
| [`ban-ts-comment`](https://typescript-eslint.io/rules/ban-ts-comment/)                                                                                                              | A suppression changes what the compiler proves.                                                                                 | Disallow silent ignores. Require a description on purposeful `@ts-expect-error` comments, including negative type tests.                                                |

Validate request data, queue messages, and third-party responses at the boundary with a runtime schema such as [Zod](https://zod.dev/). A lint rule can require a particular import or call shape. A test with a malformed payload proves what happens when it arrives. For [Cloudflare Workers](cloudflare-wrangler.md#type-the-environment), generate binding types before checking them and exercise platform behavior in the Worker runtime.

## Architecture, interface code, and dependencies

| Check                                                                                                                                                                                  | What it catches                                                                                                                                                          | How to tune it                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`no-restricted-imports`](https://eslint.org/docs/latest/rules/no-restricted-imports) scoped to a directory                                                                            | A browser component imports a server module, or domain logic reaches directly into infrastructure.                                                                       | Cover the aliases and relative paths used in the project. Give the diagnostic a public import or module to use. It checks static imports, so inspect dynamic or transitive paths separately.                                                                     |
| [dependency-cruiser](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) and [package exports](https://nodejs.org/api/packages.html#package-entry-points) | Package internals leak through deep imports, or a dependency cycle makes two parts hard to change independently.                                                         | Start with one forbidden dependency edge and test both sides. Check resolution for your aliases and allow type-only edges where they pose no problem.                                                                                                            |
| [React Hooks rules](https://react.dev/reference/eslint-plugin-react-hooks) and [React Router route type generation](https://reactrouter.com/explanation/type-safety)                   | Conditional hooks, stale dependencies, and loaders or actions that drift from their routes.                                                                              | Apply the hook rules to React code. Run `react-router typegen` before the compiler check. Fix effect dependencies where the value is read instead of silencing the warning.                                                                                      |
| [`eslint-plugin-jsx-a11y`](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y) and design system import restrictions                                                                 | An unlabeled control or a second component library can slip into a feature diff.                                                                                         | Teach the plugin about approved wrapper components where appropriate. Check roles, focus, contrast, and layout in the browser. Use the [Design Tokens specification](https://www.designtokens.org/) for shared values when the project needs an exchange format. |
| [Knip](https://knip.dev/guides/handling-issues) and duplication reports                                                                                                                | Unreferenced exports, packages, and old implementation paths make the next change harder to find.                                                                        | Account for framework entry points, scripts, and dynamically loaded modules before removing anything. Read similar code before consolidating it. Two copies may have different reasons to change.                                                                |
| [ast-grep](https://ast-grep.github.io/guide/project/lint-rule.html) or [custom ESLint rules](https://eslint.org/docs/latest/extend/custom-rules)                                       | A recurring local pattern the stock rules can't express, such as reading configuration from the environment in a route that should use a validated configuration object. | Scope the rule to the runtime and directories it understands. Add a failing and a passing example. Give the message an alternative the reader can find in the project.                                                                                           |

Suppose route code keeps importing from an infrastructure folder directly. This is an extra ESLint entry for a project that uses both an `@/` alias and relative imports. Adjust the matchers and the diagnostic together:

```js
{
  files: ['app/routes/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [{
        regex: '^(?:@/|(?:\\.\\./)+)infrastructure(?:/|$)',
        message: 'Call the application service from this route. It owns access to infrastructure.',
      }],
    }],
  },
}
```

Put the restriction in the command the agent already runs. A rule that recommends a module that doesn't exist sends the agent looking for somewhere else to put the code.

## Keep test and release evidence trustworthy

Use different overrides for [Vitest](https://github.com/vitest-dev/eslint-plugin-vitest) and [Playwright](https://github.com/playwright-community/eslint-plugin-playwright). Both have test-focused rules, with different names and APIs.

| Check                                                                                                                      | Why I'd add it                                                                                                                                                                                                | What I'd review                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest/no-focused-tests` and `playwright/no-focused-test`                                                                 | A stray `.only` makes a green run speak for a tiny subset. Enable runner-level protection too, such as Playwright's [`forbidOnly`](https://playwright.dev/docs/api/class-testconfig#test-config-forbid-only). | Focused runs during editing should come from CLI selection. Scope the lint rules to their respective test files.                                                                          |
| `vitest/no-disabled-tests` and `playwright/no-skipped-test`                                                                | A test that stopped running can look identical to a passing test in a summary.                                                                                                                                | Some platform or environment exclusions are intentional. Give those an explicit reason and review their coverage separately.                                                              |
| `vitest/expect-expect` and `playwright/prefer-web-first-assertions`                                                        | Make tests assert something and wait on application behavior.                                                                                                                                                 | Assertion wrappers and contract helpers may need configuration. A syntactic assertion count says little about what the test proves.                                                       |
| `playwright/no-wait-for-timeout` and `playwright/no-force-option`                                                          | Sleeps and forced clicks can hide the fact that the user can't interact with the app yet.                                                                                                                     | Wait for the relevant role, state, or response. Keep intentional low-level interaction tests visible in review.                                                                           |
| [ESLint suppression settings](https://eslint.org/docs/latest/use/configure/configuration-files#configuring-linter-options) | `reportUnusedDisableDirectives` catches obsolete exceptions. `noInlineConfig` can make inline changes to the rule set ineffective in a scope that needs that.                                                 | If you allow inline exceptions, require a reason and review additions. If you disable inline configuration, put legitimate exceptions in narrow configuration overrides and review those. |

For example, install `@vitest/eslint-plugin` and `eslint-plugin-playwright` as development dependencies. Add these imports and entries to the flat configuration if unit tests and browser tests live in separate directories. Match the globs to the scripts that actually run these suites.

```js
import vitest from '@vitest/eslint-plugin';
import playwright from 'eslint-plugin-playwright';

// Add these entries to the existing flat configuration array.
export default [
  {
    files: ['tests/unit/**/*.test.ts'],
    languageOptions: { parser },
    plugins: { vitest },
    rules: {
      'vitest/no-focused-tests': ['error', { fixable: false }],
      'vitest/expect-expect': 'warn',
    },
  },
  {
    files: ['tests/browser/**/*.spec.ts'],
    languageOptions: { parser },
    plugins: { playwright },
    rules: {
      'playwright/no-focused-test': 'error',
      'playwright/no-wait-for-timeout': 'error',
    },
  },
];
```

The `parser` is the TypeScript parser from the earlier example. The Vitest option leaves an accidental `.only` visible in the lint output during a fix run. Try one focused test and one ordinary passing test in each directory before using the override in CI.

Some changes need human review even if every lint rule passes. Look twice when a pull request deletes an assertion, changes a fixture's expected result, refreshes a screenshot baseline, increases a retry limit, or edits the check itself. Run a negative case to prove your test still fails when the product behavior is wrong. [Verification and Evidence](verification-and-evidence.md#protecting-the-oracle) covers why this matters.

Choose checks by what they can actually observe. A static rule can flag a hardcoded dev port or find a disallowed import. Tests in separate worktrees can prove that two servers have independent state. [GitHub Actions](github-actions-for-agents.md) can tie checks to a commit and protect a deployment environment. Keep deployment credentials out of ordinary validation.

## Roll the rules out

Run correctness checks and agreed architectural restrictions as errors once you've checked their behavior. Run readability budgets as warnings first. On a repository with existing violations, start in one directory or use [ESLint bulk suppressions](https://eslint.org/docs/latest/use/suppressions) for the existing errors. Review the baseline and prune entries as errors are fixed. Don't regenerate it as part of the ordinary check. A baseline per file and rule can miss one new violation replacing an old one in the same file, so keep reviewing touched code.

Print the filename, line, rule, and a concrete repair. Verify a failing edit and its passing repair through the same command. If a rule keeps pointing at healthy code or trades a long file for numbered helpers, read the findings before tightening it again. Keep the decision and its rationale somewhere the next session can find them.

Keep the same rule settings for focused local runs and CI. In a [Turborepo](https://turborepo.com/docs/crafting-your-repository/caching) workspace, include shared lint configuration, TypeScript configuration, and the lockfile in the inputs that determine whether cached evidence still applies. Before trusting the cache, change a shared rule and check that consumers rerun. Focused feedback saves time when it points to the same expectations you'll enforce later.
