import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { obsidianPreprocessor } from '@stevekinney/markdown/obsidian-preprocessor';
import { normalizeObsidianMarkdown } from '@stevekinney/markdown/obsidian-normalization';

import type { ContentRepository } from './content-repository/types.ts';
import { coursesRoot, projectsRoot, repositoryRoot, writingRoot } from './content-paths.ts';
import { collectContentRepository } from './content-repository/collect.ts';
import { attachmentMimeType } from './content-repository/publication.ts';
import { buildRepositoryHash } from './content-repository/builders.ts';

const createTemporaryName = (prefix: string): string => `${prefix}-${randomUUID()}`;

const writeTextFile = async (filePath: string, contents: string): Promise<void> => {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, contents, 'utf8');
};

describe('collectContentRepository', () => {
  test('preserves manifest video MIME types for published attachments', () => {
    expect(
      attachmentMimeType('applications/website/static/audio.ogg', { videoMimeType: 'video/ogg' }),
    ).toBe('video/ogg');
    expect(
      attachmentMimeType('applications/website/static/audio.ogg', { videoMimeType: null }),
    ).toBe('audio/ogg');
  });

  let repositoryPromise: Promise<ContentRepository>;

  beforeAll(async () => {
    repositoryPromise = collectContentRepository();
    await repositoryPromise;
  });

  test('validates the current repository content graph', async () => {
    const repository = await repositoryPromise;
    const errors = repository.validationIssues.filter((i) => i.severity !== 'warning');
    expect(errors).toEqual([]);
    expect(repository.meta.routeCount).toBeGreaterThan(800);
    expect(repository.meta.sourceFileCount).toBeGreaterThan(800);
  });

  test('builds a route map for writing, course, lesson, and project content', async () => {
    const repository = await repositoryPromise;
    expect(repository.routes['/writing/setup-python']).toMatchObject({
      contentType: 'writing',
      slug: 'setup-python',
      sourcePath: 'writing/setup-python.md',
    });

    expect(repository.routes['/courses/testing']).toMatchObject({
      contentType: 'course',
      courseSlug: 'testing',
      sourcePath: 'courses/testing/README.md',
    });

    expect(repository.routes['/courses/testing/the-basics']).toMatchObject({
      contentType: 'lesson',
      courseSlug: 'testing',
      lessonSlug: 'the-basics',
      sourcePath: 'courses/testing/the-basics.md',
    });

    expect(repository.routes['/projects/weft']).toMatchObject({
      contentType: 'project',
      projectSlug: 'weft',
      sourcePath: 'projects/weft.md',
      npmPackages: ['@lostgradient/weft'],
    });
  });

  test('produces deterministic metadata for content routes', async () => {
    const repository = await repositoryPromise;
    const route = repository.routes['/writing/setup-python'];

    expect(route.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(route).not.toHaveProperty('llmsPath');
    expect(route.openGraphPath).toBe('/writing/setup-python/open-graph.jpg');
  });

  test('includes derived dates in the repository hash even when source bytes are unchanged', () => {
    const sources = new Map([['writing/post.md', 'unchanged source hash']]);
    const original = {
      modified: new Map([['writing/post.md', '2025-01-01T01:00:00.000Z']]),
      courses: new Map<string, string>(),
    };
    const amended = {
      ...original,
      modified: new Map([['writing/post.md', '2025-01-01T02:00:00.000Z']]),
    };
    const courseRemoval = {
      ...original,
      courses: new Map([['testing', '2025-01-01T03:00:00.000Z']]),
    };
    expect(buildRepositoryHash(sources, original)).not.toBe(buildRepositoryHash(sources, amended));
    expect(buildRepositoryHash(sources, original)).not.toBe(
      buildRepositoryHash(sources, courseRemoval),
    );
  });

  test('includes npm package metadata for every package-backed project', async () => {
    const repository = await repositoryPromise;
    const npmPackagesByProject = Object.fromEntries(
      repository.projects
        .filter((project) => project.npmPackages)
        .map((project) => [project.slug, project.npmPackages]),
    );

    expect(npmPackagesByProject).toEqual({
      cinder: ['@lostgradient/cinder', '@lostgradient/chat'],
      environmentalist: ['@lostgradient/environmentalist'],
      'eslint-plugin-temporal': ['eslint-plugin-temporal'],
      'github-webhook-schemas': ['github-webhook-schemas'],
      octavian: ['octavian'],
      'prose-writer': ['prose-writer'],
      'temporal-explorer': ['temporal-explorer'],
      'temporal-mcp': ['temporal-mcp'],
      weft: ['@lostgradient/weft'],
    });
  });

  test('lists one prerender entry per page and none for a .md address, which is a twin', async () => {
    const repository = await repositoryPromise;
    const { writing, courses, lessons, projects } = repository.prerenderEntries;

    expect(writing).toContainEqual({ slug: 'setup-python' });
    expect(courses).toContainEqual({ course: 'testing' });
    expect(lessons).toContainEqual({ course: 'testing', lesson: 'the-basics' });
    expect(projects).toContainEqual({ project: 'weft' });
    expect(writing).toHaveLength(repository.writing.length);
    expect(courses).toHaveLength(repository.courses.length);
    expect(lessons).toHaveLength(repository.lessons.length);
    const addresses = [
      ...writing.map(({ slug }) => slug),
      ...courses.map(({ course }) => course),
      ...lessons.map(({ lesson }) => lesson),
    ];
    expect(addresses.filter((address) => address.endsWith('.md'))).toEqual([]);
  });

  test('extracts canonical Tailwind playground definitions', async () => {
    const repository = await repositoryPromise;
    expect(repository.playgrounds.length).toBeGreaterThan(0);
    expect(repository.playgrounds.every((playground) => playground.height > 0)).toBe(true);
  });

  test('reports a project with unparsable frontmatter as an issue instead of throwing', async () => {
    const projectPath = path.join(
      projectsRoot,
      `${createTemporaryName('zz-content-bad-project')}.md`,
    );
    try {
      await writeTextFile(projectPath, '---\nname: [unclosed\n---\n\nBody.\n');

      const repository = await collectContentRepository();

      expect(
        repository.validationIssues.some(
          (issue) =>
            issue.file === `projects/${path.basename(projectPath)}` &&
            issue.message.startsWith('Cannot parse frontmatter'),
        ),
      ).toBe(true);
    } finally {
      await rm(projectPath, { force: true });
    }
  });

  test('reports missing course readmes, reserved slugs, broken links, and bad course contents', async () => {
    const courseWithoutReadme = path.join(
      coursesRoot,
      createTemporaryName('zz-content-missing-readme'),
    );
    const courseWithBadContents = path.join(
      coursesRoot,
      createTemporaryName('zz-content-bad-index'),
    );
    const reservedWritingPath = path.join(writingRoot, 'page.md');
    const brokenLinkWritingPath = path.join(
      writingRoot,
      `${createTemporaryName('zz-content-broken-link')}.md`,
    );

    await mkdir(courseWithoutReadme, { recursive: true });
    await mkdir(courseWithBadContents, { recursive: true });

    try {
      await writeTextFile(
        path.join(courseWithBadContents, 'README.md'),
        `---\ntitle: Temporary Test Course\ndescription: Temporary test course.\ndate: 2025-01-01\n---\n\nTemporary course body.\n`,
      );
      await writeTextFile(
        path.join(courseWithBadContents, 'index.toml'),
        `[[section]]\ntitle = "Broken"\n\n[[section.item]]\ntitle = "Missing lesson"\nhref = "missing-lesson.md"\n`,
      );
      await writeTextFile(
        reservedWritingPath,
        `---\ntitle: Temporary Reserved Route\ndescription: Triggers a reserved route collision.\ndate: 2025-01-01\n---\n\nTemporary content.\n`,
      );
      await writeTextFile(
        brokenLinkWritingPath,
        `---\ntitle: Temporary Broken Link\ndescription: Triggers broken link validation issues.\ndate: 2025-01-01\n---\n\n## Temporary Heading\n\n[Missing asset](/zz-temporary-missing-asset-${randomUUID()}.png)\n[Missing section](#does-not-exist)\n`,
      );

      const repository = await collectContentRepository();
      const issues = repository.validationIssues.map((issue) => `${issue.file}: ${issue.message}`);

      expect(issues).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Missing course README.md.'),
          expect.stringContaining("index.toml references missing lesson 'missing-lesson.md'."),
          expect.stringContaining("Writing slug 'page' collides with a reserved route."),
          expect.stringContaining('Missing static asset for link'),
          expect.stringContaining("Unknown heading anchor '#does-not-exist'."),
        ]),
      );
    } finally {
      await rm(courseWithoutReadme, { recursive: true, force: true });
      await rm(courseWithBadContents, { recursive: true, force: true });
      await rm(reservedWritingPath, { force: true });
      await rm(brokenLinkWritingPath, { force: true });
    }
  });

  describe('Obsidian publication dependencies', () => {
    const suffix = createTemporaryName('zz-obsidian-integration');
    const hostPath = path.join(writingRoot, `${suffix}-host.md`);
    const targetPath = path.join(writingRoot, `${suffix}-target.md`);
    const unpublishedPath = path.join(repositoryRoot, `${suffix}-unpublished.md`);
    const frontmatter = (title: string, extra = '') =>
      `---\ntitle: ${title}\ndescription: Temporary fixture.\ndate: 2025-01-01\nmodified: 2025-01-01\n${extra}---\n\n`;

    let first: ContentRepository;
    let route: string;
    let firstHash: string;
    beforeAll(async () => {
      await writeTextFile(
        targetPath,
        `${frontmatter('Obsidian Target')}## Target heading\n\nTarget body.\n`,
      );
      await writeTextFile(
        hostPath,
        `${frontmatter('Obsidian Host', 'tags: [fixture, fixture, obsidian]\naliases: [Fixture Host, Fixture Host]\n')}%%private comment%%\n\n![[${path.basename(targetPath, '.md')}]]\n`,
      );
      await writeTextFile(unpublishedPath, `${frontmatter('Unpublished Note')}Private.\n`);

      first = await collectContentRepository();
    });

    afterAll(async () => {
      await rm(hostPath, { force: true });
      await rm(targetPath, { force: true });
      await rm(unpublishedPath, { force: true });
    });

    test('normalizes metadata and excludes unpublished notes', () => {
      const hostSourcePath = path.relative(repositoryRoot, hostPath).split(path.sep).join('/');
      const targetSourcePath = path.relative(repositoryRoot, targetPath).split(path.sep).join('/');
      const hostDocument = first.publicationIndex.documents.find(
        (item) => item.sourcePath === hostSourcePath,
      );
      const hostNormalized = first.normalizedDocuments[hostSourcePath];

      expect(hostDocument?.aliases).toEqual(['Fixture Host']);
      const hostEntry = first.writing.find((item) => item.sourcePath === hostSourcePath);
      expect(hostEntry).toBeDefined();
      expect(hostEntry).not.toHaveProperty('tags');
      expect(
        first.publicationIndex.documents.some(
          (item) =>
            item.sourcePath ===
            path.relative(repositoryRoot, unpublishedPath).split(path.sep).join('/'),
        ),
      ).toBe(false);
      expect(hostNormalized.markdown).not.toContain('private comment');
      expect(hostNormalized.dependencies).toContain(targetSourcePath);

      route = hostDocument!.route;
      firstHash = first.routes[route].sourceHash;
    });

    test('invalidates host hashes when embedded dependencies change', async () => {
      await writeTextFile(
        targetPath,
        `${frontmatter('Obsidian Target')}## Target heading\n\nChanged target body.\n`,
      );
      const second = await collectContentRepository();
      expect(second.routes[route].sourceHash).not.toBe(firstHash);
    });
  });

  test('preprocessor reads embedded notes from the artifact and reports only the artifact', async () => {
    const suffix = createTemporaryName('zz-obsidian-preprocessor');
    const hostPath = path.join(writingRoot, `${suffix}-host.md`);
    const targetPath = path.join(writingRoot, `${suffix}-target.md`);
    const leafPath = path.join(writingRoot, `${suffix}-leaf.md`);
    const artifactPath = path.join(repositoryRoot, 'tmp', `${suffix}.json`);
    const frontmatter = (title: string) =>
      `---\ntitle: ${title}\ndescription: Temporary fixture.\ndate: 2025-01-01\nmodified: 2025-01-01\n---\n\n`;

    try {
      const leafSource = `${frontmatter('Leaf')}Leaf body.\n`;
      const targetSource = `${frontmatter('Target')}![[${path.basename(leafPath, '.md')}]]\n`;
      const hostSource = `${frontmatter('Host')}![[${path.basename(targetPath, '.md')}]]\n`;
      await writeTextFile(hostPath, hostSource);
      await writeTextFile(targetPath, targetSource);
      await writeTextFile(leafPath, leafSource);

      const sourcePath = (filename: string): string =>
        path.relative(repositoryRoot, filename).split(path.sep).join('/');
      const hostSourcePath = sourcePath(hostPath);
      const targetSourcePath = sourcePath(targetPath);
      const leafSourcePath = sourcePath(leafPath);
      const publicationIndex = {
        documents: [
          { sourcePath: hostSourcePath, route: `/writing/${suffix}-host`, source: hostSource },
          {
            sourcePath: targetSourcePath,
            route: `/writing/${suffix}-target`,
            source: targetSource,
          },
          { sourcePath: leafSourcePath, route: `/writing/${suffix}-leaf`, source: leafSource },
        ],
        attachments: [],
      };
      const targetNormalized = normalizeObsidianMarkdown(targetSource, {
        sourcePath: targetSourcePath,
        publicationIndex,
      });
      const hostNormalized = normalizeObsidianMarkdown(hostSource, {
        sourcePath: hostSourcePath,
        publicationIndex,
      });
      await writeTextFile(
        artifactPath,
        JSON.stringify({
          publicationIndex,
          documents: {
            [hostSourcePath]: hostNormalized,
            [targetSourcePath]: targetNormalized,
            [leafSourcePath]: normalizeObsidianMarkdown(leafSource, {
              sourcePath: leafSourcePath,
              publicationIndex,
            }),
          },
        }),
      );
      const preprocessor = obsidianPreprocessor({ artifactPath, repositoryRoot });
      const result = await preprocessor.markup!({ content: hostSource, filename: hostPath });
      // The embedded notes still shape the output, but they reach it through the artifact.
      expect(hostNormalized.dependencies).toEqual([leafSourcePath, targetSourcePath]);
      expect(result?.dependencies).toEqual([artifactPath]);
      expect(result?.code).toContain('Leaf body.');

      const changedHost = `${frontmatter('Host')}Changed host.\n`;
      const changed = await preprocessor.markup!({ content: changedHost, filename: hostPath });
      expect(changed?.code).toContain('Changed host.');
      expect(changed?.code).not.toContain('Leaf body.');
    } finally {
      await rm(hostPath, { force: true });
      await rm(targetPath, { force: true });
      await rm(leafPath, { force: true });
      await rm(artifactPath, { force: true });
    }
  });

  test('preprocessor reports the artifact, never another document, as its dependency', async () => {
    // vite-plugin-svelte emits a change for every file that depends on a changed one. When two
    // notes each named the other, that walk went round until the dev server's stack overflowed.
    const suffix = createTemporaryName('zz-obsidian-cycle');
    const firstPath = path.join(writingRoot, `${suffix}-first.md`);
    const secondPath = path.join(writingRoot, `${suffix}-second.md`);
    const artifactPath = path.join(repositoryRoot, 'tmp', `${suffix}.json`);
    const frontmatter = (title: string) =>
      `---\ntitle: ${title}\ndescription: Temporary fixture.\ndate: 2025-01-01\n---\n\n`;
    const sourcePath = (filename: string): string =>
      path.relative(repositoryRoot, filename).split(path.sep).join('/');
    const firstSourcePath = sourcePath(firstPath);
    const secondSourcePath = sourcePath(secondPath);

    // Each note names the other, and each names itself: the first through a link to its own
    // heading, the second by embedding a note that links back to it.
    const firstSource = `${frontmatter('First')}## Shared heading\n\nSee [the second note](${suffix}-second.md) and [[#Shared heading]].\n`;
    const secondSource = `${frontmatter('Second')}See [[${suffix}-first]].\n\n![[${suffix}-first]]\n`;
    const publicationIndex = {
      documents: [
        { sourcePath: firstSourcePath, route: `/writing/${suffix}-first`, source: firstSource },
        { sourcePath: secondSourcePath, route: `/writing/${suffix}-second`, source: secondSource },
      ],
      attachments: [],
    };
    const firstNormalized = normalizeObsidianMarkdown(firstSource, {
      sourcePath: firstSourcePath,
      publicationIndex,
    });
    const secondNormalized = normalizeObsidianMarkdown(secondSource, {
      sourcePath: secondSourcePath,
      publicationIndex,
    });
    // Content hashes still follow the document graph, cycle and all.
    expect(firstNormalized.dependencies).toEqual([firstSourcePath, secondSourcePath]);
    expect(secondNormalized.dependencies).toEqual([firstSourcePath, secondSourcePath]);

    try {
      await writeTextFile(
        artifactPath,
        JSON.stringify({
          publicationIndex,
          documents: {
            [firstSourcePath]: firstNormalized,
            [secondSourcePath]: secondNormalized,
          },
        }),
      );
      const preprocessor = obsidianPreprocessor({ artifactPath, repositoryRoot });
      // Neither note exists on disk. The transform resolves both from the artifact, which is
      // why the artifact is the only file whose change can alter its output.
      for (const [filename, source] of [
        [firstPath, firstSource],
        [secondPath, secondSource],
      ] as const) {
        const unchanged = await preprocessor.markup!({ content: source, filename });
        const edited = await preprocessor.markup!({ content: `${source}\nEdited.\n`, filename });
        expect(unchanged?.dependencies).toEqual([artifactPath]);
        expect(edited?.dependencies).toEqual([artifactPath]);
      }
    } finally {
      await rm(artifactPath, { force: true });
    }
  });
});

describe('buildRepositoryHash ordering', () => {
  test('orders source files by code unit so every machine computes the same hash', () => {
    // Locale collation would put `a.md` before `README.md`; code-unit order puts `README.md` first.
    const history = { modified: new Map<string, string>(), courses: new Map<string, string>() };
    const hash = buildRepositoryHash(
      new Map([
        ['a.md', '1'],
        ['README.md', '2'],
      ]),
      history,
    );
    const expected = createHash('sha256')
      .update('README.md:2|a.md:1')
      .update(JSON.stringify({ modified: [], courses: [] }))
      .digest('hex');
    expect(hash).toBe(expected);
  });
});
