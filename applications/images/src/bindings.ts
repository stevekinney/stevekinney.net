/**
 * Type-only: `index.ts` declares narrow binding types so its tests can pass fakes. This fails
 * `bun run check` when the real bindings, generated from `wrangler.jsonc` into
 * `worker-configuration.d.ts` as `Env`, stop satisfying them. Nothing imports this file, so the
 * generated globals stay out of every other program that type-checks `index.ts`.
 */
import type { Environment } from './index.ts';

type Assert<Condition extends true> = Condition;

export type BindingsSatisfyEnvironment = Assert<Env extends Environment ? true : false>;
