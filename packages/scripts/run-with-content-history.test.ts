import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { resolveContentRevision } from './run-with-content-history.ts';

const script = path.resolve(import.meta.dir, 'run-with-content-history.ts');

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

const git = async (root: string, arguments_: string[]): Promise<string> => {
  const child = Bun.spawn(['git', ...arguments_], { cwd: root, stdout: 'pipe', stderr: 'pipe' });
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(error);
  return output.trim();
};

const commitFile = async (root: string, file: string, contents: string): Promise<string> => {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), contents);
  await git(root, ['add', '.']);
  await git(root, ['commit', '-qm', `change ${file}`]);
  return git(root, ['rev-parse', 'HEAD']);
};

describe('resolveContentRevision', () => {
  test('moves with content and with the sources that date a page, not with tests or other code', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'content-revision-'));
    roots.push(root);
    await git(root, ['init', '-q']);
    await git(root, ['config', 'user.email', 'tests@example.com']);
    await git(root, ['config', 'user.name', 'Tests']);
    const routes = path.join(root, 'routes');

    await commitFile(root, 'writing/post.md', 'one');
    await commitFile(root, 'routes/privacy/+page.svelte', 'one');
    const experiment = await commitFile(root, 'routes/experiments/alpha/+page.svelte', 'one');
    await commitFile(root, 'routes/experiments/alpha/helper.test.ts', 'a test');
    await commitFile(root, 'source/code.ts', 'code');
    expect(await resolveContentRevision(root, routes)).toBe(experiment);

    const privacy = await commitFile(root, 'routes/privacy/+page.svelte', 'two');
    expect(await resolveContentRevision(root, routes)).toBe(privacy);

    const content = await commitFile(root, 'writing/post.md', 'two');
    expect(await resolveContentRevision(root, routes)).toBe(content);
  });
});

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
