import { describe, expect, test } from 'bun:test';

import {
  BLOCK_COUNT,
  BLOCK_SIZE,
  DEFAULT_PORTS,
  FIRST_DERIVED_PORT,
  developmentPort,
  findCheckout,
  portsFor,
  portsForBlock,
} from './ports.ts';

/** Ports other servers on this machine take by default; no derived port may be one of them. */
const RESERVED = [4444, 4445, 5173, 6006, 8787, 9229, 9230];
const EPHEMERAL_START = 49_152;

describe('derived ports', () => {
  const blocks = Array.from({ length: BLOCK_COUNT }, (_, block) => portsForBlock(block));
  const all = blocks.flatMap((ports) => [ports.development, ports.preview, ports.inspector ?? 0]);

  test('no two blocks share a port', () => {
    expect(new Set(all).size).toBe(all.length);
  });

  test('every port stays inside its own block', () => {
    for (const [block, ports] of blocks.entries()) {
      const first = FIRST_DERIVED_PORT + block * BLOCK_SIZE;
      for (const port of [ports.development, ports.preview, ports.inspector ?? 0]) {
        expect(port).toBeGreaterThanOrEqual(first);
        expect(port).toBeLessThan(first + BLOCK_SIZE);
      }
    }
  });

  test('no derived port is a default or in the ephemeral range', () => {
    for (const port of all) {
      expect(RESERVED).not.toContain(port);
      expect(port).toBeLessThan(EPHEMERAL_START);
    }
  });
});

describe('portsFor', () => {
  test('the main checkout keeps the documented ports', () => {
    expect(portsFor({ root: '/repository', linked: false }, {})).toEqual(DEFAULT_PORTS);
  });

  test('CI keeps the documented ports even in a linked worktree', () => {
    expect(portsFor({ root: '/repository/worktree', linked: true }, { CI: 'true' })).toEqual(
      DEFAULT_PORTS,
    );
  });

  test('a linked worktree gets a derived block that depends on its path', () => {
    const first = portsFor({ root: '/worktrees/one', linked: true }, {});
    const again = portsFor({ root: '/worktrees/one', linked: true }, {});
    expect(first).toEqual(again);
    expect(first.development).toBeGreaterThanOrEqual(FIRST_DERIVED_PORT);
    expect(first.inspector).toBe(first.development + 2);
  });
});

describe('findCheckout', () => {
  test('reads the real checkout this test runs in', () => {
    const checkout = findCheckout(import.meta.dirname);
    expect(checkout?.root).toBeString();
    expect(import.meta.dirname.startsWith(checkout?.root ?? '\0')).toBe(true);
  });

  test('is undefined outside Git', () => {
    expect(findCheckout('/')).toBeUndefined();
  });
});

describe('developmentPort', () => {
  const ports = portsForBlock(7);

  test('uses the checkout’s port when no launcher assigned one', () => {
    expect(developmentPort(ports, {})).toBe(ports.development);
    expect(developmentPort(ports, { PORT: '' })).toBe(ports.development);
  });

  test('uses PORT when a launcher assigned one', () => {
    expect(developmentPort(ports, { PORT: '4519' })).toBe(4519);
  });

  test('refuses a PORT that is not a port number', () => {
    expect(() => developmentPort(ports, { PORT: 'abc' })).toThrow('not a port number');
    expect(() => developmentPort(ports, { PORT: '70000' })).toThrow('not a port number');
  });
});
