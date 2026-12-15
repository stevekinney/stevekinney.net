import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, chmod, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { repositoryRoot } from './content-paths.ts';
import { runContentCommand } from './run-with-content-history.ts';

const runGit = async (
  cwd: string,
  argumentsList: string[],
  environment?: Record<string, string | undefined>,
): Promise<string> => {
  const child = Bun.spawn(['git', ...argumentsList], {
    cwd,
    env: environment,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [output, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(error.trim());
  return output.trim();
};

// The two limits here guard against a hang. They are not a performance budget. On CI the
// collection takes anywhere from 11 to 19 seconds on main, depending on the runner, and it grows
// with the corpus, so the earlier 20-second limit had started to fail healthy runs. The test's own
// limit sits above the child's because the suite runs with --timeout 30000, which would otherwise
// end the test first. Making the collection faster is tracked in
// https://github.com/stevekinney/stevekinney.net/issues/243.
test('collects the complete corpus in a cold process without diagnostic logging', () => {
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      `import { collectContentRepository } from './packages/scripts/content-repository/collect.ts';
const repository = await collectContentRepository();
console.log(JSON.stringify({ routes: repository.meta.routeCount, errors: repository.validationIssues.filter(issue => issue.severity !== 'warning') }));
process.exit(0);`,
    ],
    { cwd: repositoryRoot, encoding: 'utf8', timeout: 40_000 },
  );
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  const output = JSON.parse(result.stdout) as { routes: number; errors: unknown[] };
  expect(output.routes).toBeGreaterThan(800);
  expect(output.errors).toEqual([]);
}, 45_000);

const createGitRepository = async (): Promise<string> => {
  const root = await mkdtemp(path.join(tmpdir(), 'content-workflow-source-'));
  await runGit(root, ['init', '-q']);
  await runGit(root, ['config', 'user.email', 'test@example.com']);
  await runGit(root, ['config', 'user.name', 'Test']);
  await mkdir(path.join(root, 'writing'));
  await writeFile(path.join(root, 'writing', 'post.md'), '---\ntitle: Post\n---\n\nBody\n');
  await runGit(root, ['add', '.']);
  await runGit(root, ['commit', '-qm', 'initial'], {
    ...process.env,
    GIT_AUTHOR_DATE: '2024-01-01T00:00:00Z',
    GIT_COMMITTER_DATE: '2024-01-01T00:00:00Z',
  });
  await writeFile(path.join(root, 'history.txt'), 'second commit\n');
  await runGit(root, ['add', 'history.txt']);
  await runGit(root, ['commit', '-qm', 'second']);
  return root;
};

describe('content workflow entrypoints', () => {
  test('propagates validation failures instead of ignoring a background process exit', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'content-workflow-'));
    try {
      const executable = path.join(root, 'bun');
      await writeFile(
        executable,
        '#!/bin/sh\nif [ "$2" = "content:validate" ]; then exit 7; fi\nexit 0\n',
      );
      await chmod(executable, 0o755);
      const manifest = JSON.parse(
        await readFile(path.join(repositoryRoot, 'package.json'), 'utf8'),
      );
      const child = Bun.spawn(['sh', '-c', manifest.scripts['continuous-integration:validate']], {
        cwd: root,
        env: { ...process.env, PATH: `${root}:${process.env.PATH}` },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      expect(await child.exited).toBe(7);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test('captures the real Git revision before invoking a child and preserves its exit code', async () => {
    expect(
      await runContentCommand(
        [
          process.execPath,
          '-e',
          'process.exit(/^[0-9a-f]{40}$/.test(process.env.CONTENT_GIT_REVISION ?? "") ? 23 : 1)',
        ],
        repositoryRoot,
      ),
    ).toBe(23);
  });

  test.serial('fetches full history before running in a shallow checkout', async () => {
    const source = await createGitRepository();
    const shallow = await mkdtemp(path.join(tmpdir(), 'content-workflow-shallow-'));
    try {
      await runGit(tmpdir(), ['clone', '--depth', '1', `file://${source}`, shallow]);
      expect(await runGit(shallow, ['rev-parse', '--is-shallow-repository'])).toBe('true');
      expect(
        await runContentCommand(['sh', '-c', 'test "$(git rev-list --count HEAD)" -ge 2'], shallow),
      ).toBe(0);
      expect(await runGit(shallow, ['rev-parse', '--is-shallow-repository'])).toBe('false');
    } finally {
      await rm(source, { recursive: true, force: true });
      await rm(shallow, { recursive: true, force: true });
    }
  });

  test.serial('explains why content history could not be fetched', async () => {
    const source = await createGitRepository();
    const shallow = await mkdtemp(path.join(tmpdir(), 'content-workflow-shallow-'));
    try {
      await runGit(tmpdir(), ['clone', '--depth', '1', `file://${source}`, shallow]);
      await runGit(shallow, ['remote', 'remove', 'origin']);
      await expect(runContentCommand(['sh', '-c', 'exit 0'], shallow)).rejects.toThrow(
        /Content dates require full history.*git fetch --unshallow origin.*Cannot prepare content history/,
      );
    } finally {
      await rm(source, { recursive: true, force: true });
      await rm(shallow, { recursive: true, force: true });
    }
  });

  test.serial('hashes CONTENT_GIT_REVISION only into tasks that declare it', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'content-workflow-turbo-'));
    try {
      await mkdir(path.join(root, 'packages', 'fixture'), { recursive: true });
      await writeFile(
        path.join(root, 'package.json'),
        JSON.stringify({
          name: 'content-workflow-turbo-fixture',
          private: true,
          packageManager: 'bun@1.3.2',
          workspaces: ['packages/*'],
        }),
      );
      await writeFile(
        path.join(root, 'packages', 'fixture', 'package.json'),
        JSON.stringify({ name: 'fixture', scripts: { check: 'exit 0', history: 'exit 0' } }),
      );
      await writeFile(
        path.join(root, 'turbo.json'),
        JSON.stringify({
          $schema: 'https://turbo.build/schema.json',
          tasks: { check: {}, history: { env: ['CONTENT_GIT_REVISION'] } },
        }),
      );
      const turbo = path.resolve(repositoryRoot, 'node_modules/.bin/turbo');
      const hashes = await Promise.all(
        ['revision-a', 'revision-b'].map(async (revision) => {
          const child = Bun.spawn(
            [turbo, 'run', 'check', 'history', '--dry=json', '--output-logs=none'],
            {
              cwd: root,
              env: { ...process.env, CONTENT_GIT_REVISION: revision },
              stdout: 'pipe',
              stderr: 'pipe',
            },
          );
          const [output, error, code] = await Promise.all([
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
            child.exited,
          ]);
          if (code !== 0) throw new Error(error);
          const tasks = JSON.parse(output).tasks as { task: string; hash: string }[];
          const hashOf = (task: string): string => tasks.find((entry) => entry.task === task)!.hash;
          return { check: hashOf('check'), history: hashOf('history') };
        }),
      );
      // A task that declares the variable is keyed by it; a task that does not is untouched.
      expect(hashes[0]!.history).not.toBe(hashes[1]!.history);
      expect(hashes[0]!.check).toBe(hashes[1]!.check);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
