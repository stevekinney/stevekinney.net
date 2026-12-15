import { describe, expect, test } from 'bun:test';
import path from 'node:path';

const script = path.resolve(import.meta.dir, 'run-in-parallel.ts');

const run = (commands: string[]) =>
  Bun.spawnSync(['bun', script, ...commands], { stdout: 'pipe', stderr: 'pipe' });

describe('run-in-parallel', () => {
  test('exits 0 when every command succeeds', () => {
    expect(run(['true', 'echo ok']).exitCode).toBe(0);
  });

  test('exits non-zero when any command fails and names it', () => {
    const result = run(['true', 'exit 3', 'true']);
    expect(result.exitCode).toBe(3);
    expect(result.stderr.toString()).toContain('exit 3');
  });

  test('runs the commands concurrently', () => {
    const started = Date.now();
    expect(run(['sleep 1', 'sleep 1', 'sleep 1']).exitCode).toBe(0);
    expect(Date.now() - started).toBeLessThan(2500);
  });

  test('requires a command', () => {
    expect(run([]).exitCode).toBe(2);
  });
});
