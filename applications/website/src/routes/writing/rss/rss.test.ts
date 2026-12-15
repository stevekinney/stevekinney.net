import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WritingIndexEntry } from '@stevekinney/utilities/content-types';

const state = vi.hoisted(() => ({ posts: [] as WritingIndexEntry[] }));

vi.mock('$lib/server/content', () => ({
  getPostIndex: () => state.posts,
}));

vi.mock('$lib/server/content-documents', () => ({
  renderWritingDocument: async (sourcePath: string) =>
    `<section><h2 id="top">Heading</h2><p>From ${sourcePath}: a <a href="/courses/testing">course</a> & <a href="#top">top</a>.</p><img src="/pic.png" alt=""><pre><code>a &lt; b\n  c</code></pre><script>alert(1)</script></section>`,
}));

import { GET } from './+server';

const buildPost = (overrides: Partial<WritingIndexEntry> = {}): WritingIndexEntry => ({
  title: 'A Post',
  description: 'A description.',
  date: '2024-01-01',
  modified: '2024-01-01T00:00:00.000Z',
  slug: 'a-post',
  sourcePath: 'writing/a-post.md',
  sourceHash: 'source-hash',
  path: '/writing/a-post',
  ...overrides,
});

const feedUpdated = (body: string): string =>
  body.split('<entry>')[0].match(/<updated>([^<]+)<\/updated>/)?.[1] ?? '';

describe('GET /writing/rss', () => {
  beforeEach(() => {
    state.posts = [];
  });

  it('uses the newest effective modified timestamp for the feed and HTTP metadata', async () => {
    state.posts = [
      buildPost({ modified: '2024-02-01T00:00:00.000Z' }),
      buildPost({
        slug: 'older-post',
        path: '/writing/older-post',
        modified: '2024-01-15T00:00:00.000Z',
      }),
    ];

    const response = await GET();
    const body = await response.text();

    expect(feedUpdated(body)).toBe('2024-02-01T00:00:00.000Z');
    expect(response.headers.get('Last-Modified')).toBe(new Date('2024-02-01').toUTCString());
    expect(response.headers.get('ETag')).toMatch(/^"[a-f0-9]{64}"$/);
  });

  it('changes the ETag when content changes without changing timestamps', async () => {
    state.posts = [buildPost()];
    const first = await GET();
    const firstEtag = first.headers.get('ETag');

    state.posts = [buildPost({ title: 'Updated title' })];
    const second = await GET();

    expect(second.headers.get('ETag')).not.toBe(firstEtag);
  });

  it('renders an empty feed with a deterministic epoch timestamp', async () => {
    const response = await GET();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(feedUpdated(body)).toBe('1970-01-01T00:00:00.000Z');
    expect(response.headers.get('Last-Modified')).toBe('Thu, 01 Jan 1970 00:00:00 GMT');
    expect(body).not.toContain('<entry>');
  });

  describe('entries', () => {
    const parse = async (): Promise<Document> => {
      const xml = await (await GET()).text();
      return new JSDOM(xml, { contentType: 'application/xml' }).window.document;
    };

    it('is well-formed XML', async () => {
      state.posts = [buildPost(), buildPost({ slug: 'b', path: '/writing/b' })];

      const document = await parse();

      expect(document.documentElement.localName).toBe('feed');
      expect(document.getElementsByTagName('entry')).toHaveLength(2);
    });

    it('carries the summary and the whole rendered post, escaped as HTML text', async () => {
      state.posts = [buildPost()];

      const entry = (await parse()).getElementsByTagName('entry')[0];
      const content = entry.getElementsByTagName('content')[0];

      expect(entry.getElementsByTagName('summary')[0].textContent).toBe('A description.');
      expect(content.getAttribute('type')).toBe('html');
      expect(content.textContent).toContain('<h2 id="top">Heading</h2>');
      expect(content.textContent).toContain('From writing/a-post.md');
      expect(content.textContent).toContain('<code>a &lt; b\n  c</code>');
      expect(content.textContent).not.toContain('<script');
    });

    it('makes every link and image in the content absolute', async () => {
      state.posts = [buildPost()];

      const content = (await parse()).getElementsByTagName('content')[0].textContent ?? '';

      expect(content).toContain('href="https://stevekinney.com/courses/testing"');
      expect(content).toContain('href="https://stevekinney.com/writing/a-post#top"');
      expect(content).toContain('src="https://stevekinney.com/pic.png"');
      expect(content).not.toMatch(/(?:href|src)="(?!https?:)/);
    });

    it('writes the same feed on any day', async () => {
      state.posts = [buildPost()];
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const first = await (await GET()).text();
      vi.setSystemTime(new Date('2031-06-15T12:00:00Z'));
      const second = await (await GET()).text();
      vi.useRealTimers();

      expect(second).toBe(first);
    });
  });
});
