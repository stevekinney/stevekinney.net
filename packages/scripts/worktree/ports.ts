/**
 * The ports a checkout's servers listen on. The main checkout and CI keep the documented ports
 * (dev server 4444, preview 4445, Wrangler's own inspector default). A linked worktree gets its own
 * block of ports derived from a hash of its real path, so two worktrees' servers, and a worktree's
 * server beside the main checkout's, never ask for the same port. Every server binds its port
 * strictly: a taken port is an error, never a silent move to the next one.
 *
 * `vite.config.ts` and `playwright.config.ts` read these, so `bun dev`, the Pueue-owned dev server
 * (`packages/scripts/worktree/dev.ts`) and the integration tests agree on them.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';

export interface CheckoutPorts {
  /** Vite's dev server. */
  development: number;
  /** `wrangler dev` serving the build, as Playwright starts it. */
  preview: number;
  /** Wrangler's devtools inspector; `undefined` keeps Wrangler's default. */
  inspector: number | undefined;
}

export const DEFAULT_PORTS: CheckoutPorts = {
  development: 4444,
  preview: 4445,
  inspector: undefined,
};

/**
 * Derived blocks start well above the documented ports and the usual development defaults
 * (Storybook's 6006, Wrangler's 8787 and 9229) and end below the ephemeral range (49152 and up on
 * macOS), so neither a default nor a port the kernel hands out can land on one.
 */
export const FIRST_DERIVED_PORT = 20_000;
export const BLOCK_SIZE = 10;
export const BLOCK_COUNT = 400;

/** The canonical form of `path`: Git and Pueue both report resolved paths. */
export function canonicalPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** Which block of derived ports the checkout at `root` uses. */
export function blockFor(root: string): number {
  const digest = createHash('sha256').update(canonicalPath(root)).digest();
  return digest.readUInt32BE(0) % BLOCK_COUNT;
}

/** The ports in derived block `block`. */
export function portsForBlock(block: number): CheckoutPorts {
  const first = FIRST_DERIVED_PORT + block * BLOCK_SIZE;
  return { development: first, preview: first + 1, inspector: first + 2 };
}

export interface Checkout {
  /** The checkout's top-level directory, resolved. */
  root: string;
  /** Whether it is a linked worktree rather than the repository's main checkout. */
  linked: boolean;
}

/** The checkout `cwd` is in, or `undefined` outside Git (a source archive, for example). */
export function findCheckout(cwd: string = process.cwd()): Checkout | undefined {
  let output: string;
  try {
    output = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  } catch {
    return undefined;
  }
  const [root, gitDirectory, commonDirectory] = output.trim().split('\n');
  if (root === undefined || gitDirectory === undefined || commonDirectory === undefined) {
    return undefined;
  }
  return {
    root: canonicalPath(root),
    linked: canonicalPath(gitDirectory) !== canonicalPath(commonDirectory),
  };
}

/** The ports for `checkout`: derived for a linked worktree outside CI, the documented ones otherwise. */
export function portsFor(
  checkout: Checkout | undefined,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): CheckoutPorts {
  if (checkout === undefined || !checkout.linked || environment.CI) return DEFAULT_PORTS;
  return portsForBlock(blockFor(checkout.root));
}

/** The ports for the checkout `cwd` is in. */
export function checkoutPorts(cwd: string = process.cwd()): CheckoutPorts {
  return portsFor(findCheckout(cwd));
}

/**
 * The port Vite's dev server binds: `PORT` when a launcher assigned one (Claude Code's Browser pane
 * does, with `autoPort` in `.claude/launch.json`), otherwise the checkout's own. A `PORT` that is not
 * a port number is an error, not a silent fallback.
 */
export function developmentPort(
  checkout: CheckoutPorts,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): number {
  const assigned = environment.PORT;
  if (assigned === undefined || assigned === '') return checkout.development;
  const port = Number(assigned);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`PORT is ${JSON.stringify(assigned)}, which is not a port number.`);
  }
  return port;
}
