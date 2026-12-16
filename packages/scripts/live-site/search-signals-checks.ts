import { fetchLive, once, sameBytes, type LiveContext } from './live-site-support.ts';
import { countH1, countMatches, countMatchingLines } from './text-matching.ts';

const yesNo = (condition: boolean): string => (condition ? 'yes' : 'no');

const h1Pages = [
  '/',
  '/writing',
  '/writing/page/2',
  '/courses',
  '/courses/testing',
  '/courses/testing/the-basics',
  '/writing/agent-loops',
  '/projects',
  '/experiments',
  '/experiments/compact-or-clear',
  '/privacy',
];

/** The sitemap, robots.txt, security.txt, h1 counts, lazy widget markers, feed and Person id. */
export const runSearchSignalsChecks = async ({
  origin,
  canonicalOrigin,
  report,
}: LiveContext): Promise<void> => {
  const sitemap = once(async () => (await fetchLive(`${origin}/sitemap.xml`)).text);
  const urls = async (): Promise<number> =>
    countMatchingLines(await sitemap(), (line) => line.includes('<url>'));
  await report.check(
    'sitemap has URLs',
    async () => {
      const count = await urls();
      return count > 900 ? 'yes' : `no (${count})`;
    },
    'yes',
  );
  await report.check(
    'every sitemap URL has a lastmod',
    async () => countMatchingLines(await sitemap(), (line) => line.includes('<lastmod>')),
    String(await urls().catch(() => 'unknown')),
  );
  await report.check(
    'no padded <loc>',
    async () => countMatchingLines(await sitemap(), (line) => /<loc>\s/.test(line)),
    '0',
  );
  await report.check(
    'sitemap lists the home page',
    async () =>
      countMatchingLines(await sitemap(), (line) =>
        line.includes(`<loc>${canonicalOrigin}/</loc>`),
      ),
    '1',
  );
  await report.check(
    'sitemap lists an experiment',
    async () =>
      countMatchingLines(await sitemap(), (line) =>
        line.includes(`<loc>${canonicalOrigin}/experiments/compact-or-clear</loc>`),
      ),
    '1',
  );

  const robots = once(async () => (await fetchLive(`${origin}/robots.txt`)).text);
  await report.check(
    'robots.txt Content-Signal',
    async () =>
      countMatchingLines(
        await robots(),
        (line) => line === 'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
      ),
    '1',
  );
  await report.check(
    'robots.txt Sitemap',
    async () =>
      countMatchingLines(
        await robots(),
        (line) => line === `Sitemap: ${canonicalOrigin}/sitemap.xml`,
      ),
    '1',
  );

  const wellKnown = once(() => fetchLive(`${origin}/.well-known/security.txt`));
  const root = once(() => fetchLive(`${origin}/security.txt`));
  await report.check(
    '/.well-known/security.txt status',
    async () => (await wellKnown()).status,
    '200',
  );
  await report.check('/security.txt status', async () => (await root()).status, '200');
  await report.check(
    'both security.txt files match',
    async () => (sameBytes((await wellKnown()).bytes, (await root()).bytes) ? 'same' : 'different'),
    'same',
  );
  await report.check(
    'security.txt expires 300 to 364 days out',
    async () => {
      const line = (await wellKnown()).text
        .split('\n')
        .find((text) => text.startsWith('Expires: '));
      const expires = (line ?? '').split(' ')[1] ?? '';
      const stamp = expires.replace(/\..*$/, '');
      const expiresAt = Date.parse(`${stamp}Z`);
      if (Number.isNaN(expiresAt)) throw new Error(`cannot read the Expires date [${expires}]`);
      const days = Math.trunc((expiresAt - Date.now()) / 86_400_000);
      return days >= 300 && days <= 364 ? 'yes' : `no (${days} days)`;
    },
    'yes',
  );

  await report.check(
    '/manifest.json is gone',
    async () => (await fetchLive(`${origin}/manifest.json`)).status,
    '404',
  );

  for (const pagePath of h1Pages) {
    await report.check(
      `one h1 on ${pagePath}, inside main (total, inside main)`,
      async () => countH1((await fetchLive(`${origin}${pagePath}`)).text),
      '1 1',
    );
  }

  for (const experiment of ['workflow-visualizer', 'design-tokens', 'compact-or-clear']) {
    await report.check(
      `/experiments/${experiment} marks its lazy widgets`,
      async () =>
        yesNo(
          countMatches(
            (await fetchLive(`${origin}/experiments/${experiment}`)).text,
            /data-lazy-placeholder/g,
          ) > 0,
        ),
      'yes',
    );
  }

  const feed = once(async () => (await fetchLive(`${origin}/writing/rss`)).text);
  await report.check(
    'feed entries carry content',
    async () =>
      yesNo(countMatchingLines(await feed(), (line) => line.includes('<content type="html">')) > 0),
    'yes',
  );
  await report.check(
    'feed content links are absolute (has absolute, relative count)',
    async () => {
      const text = await feed();
      const absolute = countMatches(text, /href=&quot;https:\/\//g);
      const relative = countMatches(text, /(href|src)=&quot;\/[^/]/g);
      return `${yesNo(absolute > 0)} ${relative}`;
    },
    'yes 0',
  );

  await report.check(
    'home page names the person id',
    async () =>
      yesNo(
        countMatchingLines((await fetchLive(`${origin}/`)).text, (line) =>
          line.includes(`${canonicalOrigin}/#person`),
        ) > 0,
      ),
    'yes',
  );
};
