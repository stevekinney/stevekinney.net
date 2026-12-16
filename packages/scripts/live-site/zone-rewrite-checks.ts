import { readFile } from 'node:fs/promises';
import {
  fetchLive,
  once,
  sameBytes,
  type LiveContext,
  type LiveResponse,
} from './live-site-support.ts';
import { isExactExtensionless, markdownCompanion, parseRedirects } from './text-matching.ts';

const markdownAccept = 'text/markdown, text/html;q=0.9, */*;q=0.8';
const browserAccept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const twinOf = (pagePath: string): string => (pagePath === '/' ? '/index.md' : `${pagePath}.md`);

/** Whether any Vary header, which the edge may send more than once, names Accept. */
const variesByAccept = (response: LiveResponse): number =>
  response
    .header('vary')
    .split(',')
    .some((name) => name.replaceAll(' ', '').toLowerCase() === 'accept')
    ? 1
    : 0;

const mediaType = (response: LiveResponse): string =>
  response.header('content-type').split(';')[0] ?? '';

const locationOf = (response: LiveResponse, origin: string): string =>
  response.header('location').replace(origin, '');

/** The first match of a pattern in a page, or an empty string when there is none or the fetch fails. */
const firstMatch = async (url: string, pattern: RegExp): Promise<string> => {
  try {
    return (await fetchLive(url)).text.match(pattern)?.[0] ?? '';
  } catch {
    return '';
  }
};

/** The zone's `Accept: text/markdown` rewrite, against the deployed `_redirects` file. */
export const runZoneRewriteChecks = async ({
  origin,
  canonicalOrigin,
  redirectsPath,
  report,
}: LiveContext): Promise<void> => {
  const fetchAccepting = (accept: string, pagePath: string): Promise<LiveResponse> =>
    fetchLive(`${origin}${pagePath}`, accept);

  // Pages asked for as Markdown get their twin, byte for byte.
  const projectPath = await (async (): Promise<string> => {
    try {
      const sitemap = (await fetchLive(`${origin}/sitemap.xml`)).text;
      const escaped = canonicalOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = sitemap.match(new RegExp(`<loc>${escaped}/projects/[^<\\n]*</loc>`));
      return match ? match[0].replace(`<loc>${canonicalOrigin}`, '').replace('</loc>', '') : '';
    } catch {
      return '';
    }
  })();
  const pagePaths = [
    '/',
    '/writing/agent-loops',
    '/writing/page/2',
    '/courses/testing',
    '/courses/testing/the-basics',
    '/projects',
    ...(projectPath ? [projectPath] : []),
    '/experiments',
    '/experiments/compact-or-clear',
    '/privacy',
  ];
  for (const pagePath of pagePaths) {
    const negotiated = once(() => fetchAccepting(markdownAccept, pagePath));
    const prefix = `Markdown Accept on ${pagePath}`;
    await report.check(`${prefix} status`, async () => (await negotiated()).status, '200');
    await report.check(
      `${prefix} content type`,
      async () => (await negotiated()).header('content-type'),
      'text/markdown; charset=utf-8',
    );
    await report.check(
      `${prefix} varies by Accept`,
      async () => variesByAccept(await negotiated()),
      '1',
    );
    await report.check(
      `${prefix} serves its twin byte for byte`,
      async () => {
        const twin = await fetchLive(`${origin}${twinOf(pagePath)}`);
        return sameBytes((await negotiated()).bytes, twin.bytes) ? 'same' : 'different';
      },
      'same',
    );
  }

  // Browsers and clients that send no Markdown preference still get HTML.
  for (const accept of [browserAccept, '*/*']) {
    const response = once(() => fetchAccepting(accept, '/writing/agent-loops'));
    const prefix = `Accept [${accept}] on /writing/agent-loops`;
    await report.check(`${prefix} status`, async () => (await response()).status, '200');
    await report.check(`${prefix} is HTML`, async () => mediaType(await response()), 'text/html');
    await report.check(
      `${prefix} varies by Accept`,
      async () => variesByAccept(await response()),
      '1',
    );
  }

  // Addresses the rule leaves alone.
  const feed = once(() => fetchAccepting(markdownAccept, '/writing/rss'));
  await report.check(
    'Markdown Accept on /writing/rss status',
    async () => (await feed()).status,
    '200',
  );
  await report.check(
    'Markdown Accept on /writing/rss stays a feed',
    async () => (await feed()).header('content-type'),
    'application/atom+xml; charset=utf-8',
  );
  const slash = once(() => fetchAccepting(markdownAccept, '/writing/agent-loops/'));
  await report.check(
    'Markdown Accept on /writing/agent-loops/ status',
    async () => (await slash()).status,
    '307',
  );
  await report.check(
    'Markdown Accept on /writing/agent-loops/ location',
    async () => locationOf(await slash(), origin),
    '/writing/agent-loops',
  );
  await report.check(
    'Markdown Accept on a missing page status',
    async () =>
      (await fetchAccepting(markdownAccept, '/no-such-page-for-the-rewrite-check')).status,
    '404',
  );

  const lessonPath = '/courses/tailwind/before-and-after-pseudo-selectors';
  const playground = await firstMatch(
    `${origin}${lessonPath}`,
    /\/generated\/playgrounds\/[^"' \n]*\.html/,
  );
  if (playground) {
    for (const playgroundPath of [playground, playground.replace(/\.html$/, '')]) {
      const response = once(() => fetchAccepting(markdownAccept, playgroundPath));
      await report.check(
        `Markdown Accept on ${playgroundPath} status`,
        async () => (await response()).status,
        '200',
      );
      await report.check(
        `Markdown Accept on ${playgroundPath} is HTML`,
        async () => mediaType(await response()),
        'text/html',
      );
    }
  } else {
    report.fail(`no playground document found on ${lessonPath}`);
  }

  const asset = await firstMatch(`${origin}/`, /\/_app\/immutable\/[^"' \n]*/);
  const assetResponse = once(() => fetchAccepting(markdownAccept, asset));
  await report.check(
    `Markdown Accept on ${asset} status`,
    async () => (await assetResponse()).status,
    '200',
  );
  await report.check(
    `Markdown Accept on ${asset} is not Markdown`,
    async () => ((await assetResponse()).header('content-type').includes('markdown') ? 1 : 0),
    '0',
  );

  // Every exact extensionless redirect, asked for with each Accept: Markdown lands on the .md
  // companion's target.
  try {
    const rules = parseRedirects(await readFile(redirectsPath, 'utf8'));
    for (const { source, target, code } of rules) {
      if (!isExactExtensionless(source)) continue;
      const companion = markdownCompanion(rules, source);
      const browser = once(() => fetchAccepting(browserAccept, source));
      await report.check(
        `browser Accept on ${source} status`,
        async () => (await browser()).status,
        code || '302',
      );
      await report.check(
        `browser Accept on ${source} location`,
        async () => locationOf(await browser(), origin),
        target,
      );
      const negotiated = once(() => fetchAccepting(markdownAccept, source));
      await report.check(
        `Markdown Accept on ${source} status`,
        async () => (await negotiated()).status,
        companion.code || 'no companion',
      );
      await report.check(
        `Markdown Accept on ${source} location`,
        async () => locationOf(await negotiated(), origin),
        companion.target || 'no companion',
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    report.fail(`could not read ${redirectsPath}: ${message}`);
  }

  // Pages and negotiated twins still answer from the cache: the second request is the one read.
  const cacheStatus = async (accept: string): Promise<string> => {
    await fetchAccepting(accept, '/writing/agent-loops');
    return (await fetchAccepting(accept, '/writing/agent-loops')).header('cf-cache-status');
  };
  await report.check(
    '/writing/agent-loops answers from the cache',
    () => cacheStatus(browserAccept),
    'HIT',
  );
  await report.check(
    'the negotiated twin of /writing/agent-loops answers from the cache',
    () => cacheStatus(markdownAccept),
    'HIT',
  );
};
