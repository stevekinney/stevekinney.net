import { describe, expect, test } from 'bun:test';
import path from 'node:path';

const script = path.resolve(import.meta.dir, 'run-with-content-history.ts');

describe('run-with-content-history signal forwarding', () => {
  test('forwards SIGTERM to the child and returns the child exit code', async () => {
    const child = Bun.spawn(
      ['bun', script, 'sh', '-c', 'trap "exit 42" TERM; echo ready; while :; do sleep 0.1; done'],
      { stdout: 'pipe', stderr: 'pipe' },
    );

    // Wait until the grandchild is running and has installed its trap.
    const reader = child.stdout.getReader();
    let seen = '';
    while (!seen.includes('ready')) {
      const { value, done } = await reader.read();
      if (done) break;
      seen += new TextDecoder().decode(value);
    }

    child.kill('SIGTERM');
    expect(await child.exited).toBe(42);
  });
});
