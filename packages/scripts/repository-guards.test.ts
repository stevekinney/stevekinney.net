import { describe, expect, test } from 'bun:test';
import path from 'node:path';

const hook = path.resolve(import.meta.dir, '../../.lefthook/pre-commit/repository-guards.sh');

const decide = (staged: string[]): string[] => {
  const result = Bun.spawnSync(['sh', hook], {
    env: {
      ...process.env,
      REPOSITORY_GUARDS_STAGED_FILES: staged.join('\n'),
      REPOSITORY_GUARDS_DRY_RUN: '1',
    },
  });
  expect(result.exitCode).toBe(0);
  return result.stdout.toString().trim().split('\n');
};

describe('repository guards path gating', () => {
  test('a code-only commit skips both guards', () => {
    expect(
      decide(['applications/website/src/lib/a.ts', 'packages/components/b.svelte', 'turbo.json']),
    ).toEqual(['images: skip', 'content: skip']);
  });

  test('Markdown runs both guards', () => {
    expect(decide(['writing/a.md'])).toEqual(['images: run', 'content: run']);
  });

  test('the image manifest runs both guards', () => {
    expect(decide(['image-manifest.json'])).toEqual(['images: run', 'content: run']);
  });

  test('content scripts run content validation only', () => {
    expect(decide(['packages/scripts/content-repository/collect.ts'])).toEqual([
      'images: skip',
      'content: run',
    ]);
  });

  test('TOML runs content validation only', () => {
    expect(decide(['courses/a/course.toml'])).toEqual(['images: skip', 'content: run']);
  });

  test('an image path runs the image check only', () => {
    expect(decide(['writing/images/a.png'])).toEqual(['images: run', 'content: skip']);
  });

  test('an empty staged list exits early', () => {
    const result = Bun.spawnSync(['sh', hook], {
      env: { ...process.env, REPOSITORY_GUARDS_STAGED_FILES: '' },
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain('No staged files');
  });
});
