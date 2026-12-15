import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseFrontmatter } from '@stevekinney/utilities/frontmatter';

import { auditContentMetadata } from './audit.ts';

const roots: string[] = [];
const history = {
  revision: 'test',
  modified: new Map<string, string>(),
  published: new Map<string, string>(),
  courses: new Map<string, string>(),
};

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'content-metadata-'));
  roots.push(root);
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), source);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('content metadata workflow', () => {
  test('checks without writes and repairs only requested content, idempotently', async () => {
    const source =
      '---\ntitle: A useful post\ndescription: A clear description of one useful post.\ndate: 2025-01-01\nmodified: 2025-02-01\n---\n\nBody stays unchanged.\n';
    const project =
      '---\nname: Project\ndescription: A project.\ngithubUrl: https://github.com/example/project\n---\n';
    const root = await fixture({ 'writing/post.md': source, 'projects/project.md': project });
    const checked = await auditContentMetadata({ root, history });
    expect(checked.issues.some((issue) => issue.fixable)).toBe(true);
    expect(await readFile(path.join(root, 'writing/post.md'), 'utf8')).toBe(source);
    const fixed = await auditContentMetadata({ root, history, fix: true });
    expect(fixed.changedFiles).toEqual(['writing/post.md']);
    expect(fixed.issues.filter((issue) => issue.severity !== 'warning')).toEqual([]);
    expect((await auditContentMetadata({ root, history, fix: true })).changedFiles).toEqual([]);
    expect(await readFile(path.join(root, 'projects/project.md'), 'utf8')).toBe(project);
  });

  test('uses course navigation as missing title evidence without changing its labels', async () => {
    const index = '[[section]]\n[[section.item]]\ntitle = "A lesson"\nhref = "lesson.md"\n';
    const root = await fixture({
      'courses/example/index.toml': index,
      'courses/example/lesson.md':
        '---\ndescription: Learn a specific technique in this lesson.\n---\n\nLesson body.\n',
    });
    const result = await auditContentMetadata({ root, history, fix: true });
    expect(result.issues.filter((issue) => issue.severity !== 'warning')).toEqual([]);
    expect(
      parseFrontmatter(await readFile(path.join(root, 'courses/example/lesson.md'), 'utf8')).data
        .title,
    ).toBe('A lesson');
    expect(await readFile(path.join(root, 'courses/example/index.toml'), 'utf8')).toBe(index);
  });

  test('checks duplicate descriptions against documents outside an explicit file selection', async () => {
    const source =
      '---\ntitle: A lesson\ndescription: Duplicate descriptions should require editorial attention.\n---\n';
    const root = await fixture({ 'courses/a/one.md': source, 'courses/b/two.md': source });
    const result = await auditContentMetadata({ root, history, paths: ['courses/a/one.md'] });
    expect(result.issues.some((issue) => issue.message.toLowerCase().includes('duplicate'))).toBe(
      true,
    );
  });

  test.each([false, true])(
    'limits navigation parse errors to the selected course (fix: %s)',
    async (fix) => {
      const root = await fixture({
        'writing/post.md':
          '---\ntitle: A post\ndescription: A clear description of the selected post.\ndate: 2025-01-01\n---\n',
        'courses/valid/index.toml':
          '[[section]]\n[[section.item]]\ntitle = "A lesson"\nhref = "lesson.md"\n',
        'courses/valid/lesson.md':
          '---\ntitle: A lesson\ndescription: A clear description of the valid lesson.\n---\n',
        'courses/invalid/index.toml': 'title = "unterminated\n',
        'courses/invalid/lesson.md':
          '---\ntitle: Another lesson\ndescription: A clear description of another lesson.\n---\n',
        'courses/invalid/README.md':
          '---\ntitle: Another course\ndescription: A clear description of another course.\ndate: 2025-01-01\n---\n',
      });
      for (const file of ['writing/post.md', 'courses/valid/lesson.md']) {
        const result = await auditContentMetadata({ root, history, fix, paths: [file] });
        expect(result.issues).toEqual([]);
      }
      for (const paths of [
        undefined,
        ['courses/invalid/lesson.md'],
        ['courses/invalid/README.md'],
      ]) {
        const result = await auditContentMetadata({ root, history, fix, paths });
        expect(result.issues).toEqual([
          expect.objectContaining({
            file: 'courses/invalid/index.toml',
            message: expect.stringContaining('Cannot read course navigation'),
            fixable: false,
          }),
        ]);
      }
    },
  );

  test('rejects unsupported content locations and paths outside the corpus', async () => {
    const root = await fixture({ 'writing/nested/post.md': '# Not a routed source\n' });
    const result = await auditContentMetadata({ root, history });
    expect(result.issues.some((issue) => issue.file === 'writing/nested/post.md')).toBe(true);
    await expect(
      auditContentMetadata({ root, history, paths: ['../escape.md'], fix: true }),
    ).rejects.toThrow();
  });
});

describe('audit command line', () => {
  test('recognises --fix after the paths instead of treating it as a path', () => {
    const result = Bun.spawnSync(
      ['bun', path.resolve(import.meta.dir, 'audit.ts'), 'writing/does-not-exist.md', '--fix'],
      { stdout: 'pipe', stderr: 'pipe' },
    );
    const output = result.stderr.toString() + result.stdout.toString();
    expect(output).toContain('writing/does-not-exist.md');
    expect(output).not.toContain("'--fix'");
  });
});
