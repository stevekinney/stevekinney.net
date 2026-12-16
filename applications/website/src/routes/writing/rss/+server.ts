import { createHash } from 'node:crypto';

import {
  author,
  description as siteDescription,
  title as siteTitle,
  url,
} from '@stevekinney/utilities/metadata';
import { absoluteHtml } from '$lib/server/absolute-html';
import { getPostIndex } from '$lib/server/content';
import { renderWritingDocument } from '$lib/server/content-documents';

export const prerender = true;

// XML 1.0 forbids most control characters, even escaped.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

const escapeXml = (value: string): string =>
  value
    .replace(FORBIDDEN_CHARACTERS, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const element = (name: string, value: string, attributes = ''): string =>
  `<${name}${attributes}>${escapeXml(value)}</${name}>`;

export async function GET() {
  const posts = getPostIndex();
  const updated = posts.reduce((latest, post) => {
    const effective = new Date(post.modified ?? post.date);
    return effective > latest ? effective : latest;
  }, new Date(0));

  const entries = await Promise.all(
    posts.map(async ({ slug, title, date, description, modified, sourcePath }) => {
      const postUrl = `${url}/writing/${slug}`;
      const effectiveModified = modified ?? date;
      const content = absoluteHtml(await renderWritingDocument(sourcePath), postUrl);

      return [
        '  <entry>',
        `    ${element('title', title)}`,
        `    ${element('summary', description)}`,
        `    <link rel="alternate" type="text/html" href="${escapeXml(postUrl)}"/>`,
        `    ${element('id', postUrl)}`,
        `    <published>${new Date(date).toISOString()}</published>`,
        `    <updated>${new Date(effectiveModified).toISOString()}</updated>`,
        `    <author>${element('name', author)}${element('uri', url)}</author>`,
        `    ${element('content', content, ' type="html"')}`,
        '  </entry>',
      ].join('\n');
    }),
  );

  // The copyright year follows the newest post, so the same content always writes the same feed.
  const xml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  ${element('title', siteTitle)}`,
    `  ${element('subtitle', siteDescription)}`,
    `  <author>${element('name', author)}</author>`,
    `  ${element('id', `${url}/writing/rss`)}`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(url)}"/>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(`${url}/writing/rss`)}"/>`,
    `  <updated>${updated.toISOString()}</updated>`,
    `  ${element('rights', `Copyright © ${updated.getUTCFullYear()}, ${siteTitle}`)}`,
    ...entries,
    '</feed>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'Access-Control-Allow-Origin': '*',
      'Last-Modified': updated.toUTCString(),
      'X-Robots-Tag': 'all',
      'Content-Length': Buffer.byteLength(xml).toString(),
      ETag: `"${createHash('sha256').update(xml).digest('hex')}"`,
    },
  });
}
