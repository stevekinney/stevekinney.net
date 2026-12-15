import { describe, expect, it } from 'vitest';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { visit } from 'unist-util-visit';
import { VFile } from 'vfile';
import type { Root } from 'mdast';
import { fixMarkdownUrls } from '@stevekinney/markdown/remark-fix-urls';

const collectUrls = (tree: Root): string[] => {
  const urls: string[] = [];
  visit(tree, 'link', (node) => {
    urls.push(node.url);
  });
  return urls;
};

const collectDefinitionUrls = (tree: Root): string[] => {
  const urls: string[] = [];
  visit(tree, 'definition', (node) => {
    urls.push(node.url);
  });
  return urls;
};

const apply = (
  markdown: string,
  filePath = '/repository/writing/post.md',
  contentPath = 'writing',
  cwd = '/repository',
): string[] => {
  const tree = fromMarkdown(markdown) as Root;
  const file = new VFile({ path: filePath, cwd });
  fixMarkdownUrls(contentPath)(tree, file, () => {});
  return collectUrls(tree);
};

const applyDefinitions = (
  markdown: string,
  filePath = '/repository/writing/post.md',
  contentPath = 'writing',
  cwd = '/repository',
): string[] => {
  const tree = fromMarkdown(markdown) as Root;
  const file = new VFile({ path: filePath, cwd });
  fixMarkdownUrls(contentPath)(tree, file, () => {});
  return collectDefinitionUrls(tree);
};

describe('fixMarkdownUrls', () => {
  it('rewrites relative markdown links to routes', () => {
    const [url] = apply('[Next](./next.md)');
    expect(url).toBe('/writing/next');
  });

  it('preserves query strings and hashes', () => {
    const [url] = apply('[Next](next.md?utm=1#section)');
    expect(url).toBe('/writing/next?utm=1#section');
  });

  it('resolves parent directories against the file path', () => {
    const [url] = apply('[About](../about.md)', '/repository/writing/subdir/page.md');
    expect(url).toBe('/writing/about');
  });

  it('handles README and index variants as directory roots', () => {
    const [readme] = apply('[Readme](./README.md)');
    const [index] = apply('[Index](./index.md)');
    expect(readme).toBe('/writing/');
    expect(index).toBe('/writing/');
  });

  it('supports markdown extension variants and casing', () => {
    const [mdx] = apply('[Page](./page.mdx)');
    const [markdown] = apply('[Page](./page.markdown)');
    const [upper] = apply('[Page](./PAGE.MD)');
    expect(mdx).toBe('/writing/page');
    expect(markdown).toBe('/writing/page');
    expect(upper).toBe('/writing/PAGE');
  });

  it('trims trailing slashes after markdown filenames', () => {
    const [url] = apply('[Next](./next.md/)');
    expect(url).toBe('/writing/next');
  });

  it('rewrites absolute internal markdown paths', () => {
    const [url] = apply('[Storybook](/courses/storybook/README.md)');
    expect(url).toBe('/courses/storybook/');
  });

  it('skips links without markdown extensions', () => {
    const [url] = apply('[About](./about)');
    expect(url).toBe('./about');
  });

  it('skips links where the extension appears only in query or hash', () => {
    const [query] = apply('[Query](./about?ref=readme.md)');
    const [hash] = apply('[Hash](./about#readme.md)');
    expect(query).toBe('./about?ref=readme.md');
    expect(hash).toBe('./about#readme.md');
  });

  it('skips external and protocol-relative links', () => {
    const urls = apply(
      '[HTTP](https://example.com/file.md) [Proto](//cdn.example.com/file.md) [Mail](mailto:hey@example.com)',
    );
    expect(urls).toEqual([
      'https://example.com/file.md',
      '//cdn.example.com/file.md',
      'mailto:hey@example.com',
    ]);
  });

  it('skips additional external schemes', () => {
    const urls = apply(
      '[Tel](tel:+15551231234) [Data](data:text/plain,hello) [Blob](blob:https://example.com/1) [JS](javascript:void(0)) [FTP](ftp://example.com/file.md) [File](file:///tmp/readme.md)',
    );
    expect(urls).toEqual([
      'tel:+15551231234',
      'data:text/plain,hello',
      'blob:https://example.com/1',
      'javascript:void(0)',
      'ftp://example.com/file.md',
      'file:///tmp/readme.md',
    ]);
  });

  it('leaves hash-only links alone', () => {
    const [url] = apply('[Jump](#section)');
    expect(url).toBe('#section');
  });

  it('normalizes Windows separators in link paths', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'link',
              url: '..\\storybook\\README.md',
              title: null,
              children: [{ type: 'text', value: 'Storybook' }],
            },
          ],
        },
      ],
    };
    const file = new VFile({ path: '/repository/courses/figma/page.md', cwd: '/repository' });
    fixMarkdownUrls('courses')(tree, file, () => {});
    const [url] = collectUrls(tree);
    expect(url).toBe('/courses/storybook/');
  });

  it('leaves relative links alone in a file outside every content root, but still tags affiliates', () => {
    const tree = fromMarkdown(
      '[Next](./next.md) [Master.dev](https://master.dev/)\n\n[ref]: ./other.md',
    ) as Root;
    const file = new VFile({ path: '/repository/scratch/note.md', cwd: '/repository' });
    fixMarkdownUrls(['writing', 'courses'])(tree, file, () => {});
    expect(collectUrls(tree)).toEqual([
      './next.md',
      'https://master.dev/?utm_source=kinney&utm_medium=social&code=kinney',
    ]);
    expect(collectDefinitionUrls(tree)).toEqual(['./other.md']);
  });

  it('does not treat a directory that merely shares a root prefix as inside the root', () => {
    const [url] = apply('[Next](./next.md)', '/repository/writing-drafts/post.md');
    expect(url).toBe('./next.md');
  });

  it('treats Windows absolute URLs as external', () => {
    const [url] = apply(String.raw`[Doc](C:\docs\readme.md)`);
    expect(url).toBe(String.raw`C:\docs\readme.md`);
  });

  it('normalizes UNC-style paths as rooted URLs', () => {
    const [url] = apply(String.raw`[Share](\\server\share\readme.md)`);
    expect(url).toBe('/server/share/');
  });

  it('treats leading backslashes as rooted URLs', () => {
    const [url] = apply(String.raw`[Root](\courses\storybook\README.md)`);
    expect(url).toBe('/courses/storybook/');
  });

  it('rewrites reference-style definitions', () => {
    const [url] = applyDefinitions('[Next][ref]\n\n[ref]: ./next.md');
    expect(url).toBe('/writing/next');
  });

  it('adds affiliate parameters to supported course platforms', () => {
    const urls = apply(
      '[Frontend Masters](https://frontendmasters.com/courses/typescript-v4/) [Master.dev](https://master.dev/teachers/steve-kinney/)',
    );

    expect(urls).toEqual([
      'https://frontendmasters.com/courses/typescript-v4/?utm_source=kinney&utm_medium=social&code=kinney',
      'https://master.dev/teachers/steve-kinney/?utm_source=kinney&utm_medium=social&code=kinney',
    ]);
  });

  it('preserves existing query strings and hashes when adding affiliate parameters', () => {
    const [url] = apply('[Master.dev](https://master.dev/courses/typescript?preview=true#lessons)');

    expect(url).toBe(
      'https://master.dev/courses/typescript?preview=true&utm_source=kinney&utm_medium=social&code=kinney#lessons',
    );
  });

  it('does not duplicate existing affiliate parameters', () => {
    const [url] = apply(
      '[Master.dev](https://master.dev/?utm_source=kinney&utm_medium=social&code=kinney)',
    );

    expect(url).toBe('https://master.dev/?utm_source=kinney&utm_medium=social&code=kinney');
  });

  it('adds affiliate parameters to supported reference-style definitions', () => {
    const [url] = applyDefinitions('[Master.dev][master]\n\n[master]: https://master.dev/');

    expect(url).toBe('https://master.dev/?utm_source=kinney&utm_medium=social&code=kinney');
  });

  it('does not add affiliate parameters to lookalike domains', () => {
    const urls = apply(
      '[Frontend Masters](https://frontendmasters.com.example.com/) [Master.dev](https://master.dev.example.com/)',
    );

    expect(urls).toEqual([
      'https://frontendmasters.com.example.com/',
      'https://master.dev.example.com/',
    ]);
  });

  it('normalizes content paths with leading or trailing slashes', () => {
    const [url] = apply('[Next](./next.md)', '/repository/writing/post.md', '/writing/');
    expect(url).toBe('/writing/next');
  });

  it('skips rewriting when file is outside the content path', () => {
    const [url] = apply('[Next](./next.md)', '/repository/notes/post.md');
    expect(url).toBe('./next.md');
  });

  it('rewrites relative links in course lesson files', () => {
    const [url] = apply(
      '[MSW](mock-service-worker.md)',
      '/repository/courses/enterprise-ui/testing-at-scale.md',
      '../../courses',
      '/repository/applications/website',
    );
    expect(url).toBe('/courses/enterprise-ui/mock-service-worker');
  });
});
