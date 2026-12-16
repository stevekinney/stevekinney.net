import { fetchLive, once, type LiveContext } from './live-site-support.ts';
import { countMatchingLines } from './text-matching.ts';

const markdownType = 'text/markdown; charset=utf-8';

const twins: Array<[twin: string, page: string]> = [
  ['/writing/agent-loops.md', '/writing/agent-loops'],
  ['/courses/testing/the-basics.md', '/courses/testing/the-basics'],
  ['/courses/testing.md', '/courses/testing'],
  ['/projects.md', '/projects'],
  ['/writing/page/2.md', '/writing/page/2'],
  ['/privacy.md', '/privacy'],
  ['/experiments.md', '/experiments'],
  ['/experiments/compact-or-clear.md', '/experiments/compact-or-clear'],
  ['/index.md', '/'],
];

const textFiles = [
  '/llms.txt',
  '/llms-full.txt',
  '/courses/testing/llms.txt',
  '/courses/testing/llms-full.txt',
];

/** Markdown twins, llms.txt files, the retired per-page llms.txt redirect, and head links. */
export const runAgentTextChecks = async ({
  origin,
  canonicalOrigin,
  report,
}: LiveContext): Promise<void> => {
  for (const [twin, page] of twins) {
    const response = once(() => fetchLive(`${origin}${twin}`));
    await report.check(`${twin} status`, async () => (await response()).status, '200');
    await report.check(
      `${twin} content type`,
      async () => (await response()).header('content-type'),
      markdownType,
    );
    await report.check(
      `${twin} canonical`,
      async () => (await response()).header('link'),
      `<${canonicalOrigin}${page}>; rel="canonical"`,
    );
  }

  const body = once(async () => (await fetchLive(`${origin}/writing/agent-loops.md`)).text);
  await report.check(
    '/writing/agent-loops.md opens with a title',
    async () => ((await body()).startsWith('# ') ? 'yes' : 'no'),
    'yes',
  );
  await report.check(
    '/writing/agent-loops.md names its canonical',
    async () =>
      countMatchingLines(
        await body(),
        (line) => line === `Canonical: ${canonicalOrigin}/writing/agent-loops`,
      ),
    '1',
  );

  for (const textFile of textFiles) {
    const response = once(() => fetchLive(`${origin}${textFile}`));
    await report.check(`${textFile} status`, async () => (await response()).status, '200');
    await report.check(
      `${textFile} content type`,
      async () => (await response()).header('content-type'),
      'text/plain; charset=utf-8',
    );
    await report.check(
      `${textFile} noindex`,
      async () => (await response()).header('x-robots-tag'),
      'noindex',
    );
  }

  const retired = once(() => fetchLive(`${origin}/writing/agent-loops/llms.txt`));
  await report.check(
    '/writing/agent-loops/llms.txt redirects',
    async () => (await retired()).status,
    '301',
  );
  await report.check(
    '/writing/agent-loops/llms.txt redirect target',
    async () => (await retired()).header('location').replace(origin, ''),
    '/writing/agent-loops.md',
  );
  await report.check(
    'a missing twin is a 404',
    async () => (await fetchLive(`${origin}/writing/this-twin-does-not-exist.md`)).status,
    '404',
  );

  // The head, from the first `<head` through the last `</head>`, on one line.
  const headHtml = once(async () => {
    const page = (await fetchLive(`${origin}/writing/agent-loops`)).text.replaceAll('\n', ' ');
    return page.match(/<head[\s\S]*<\/head>/)?.[0] ?? '';
  });
  await report.check(
    'page links its twin',
    async () =>
      /rel="alternate" type="text\/markdown"[^>]*href="\/writing\/agent-loops.md"|href="\/writing\/agent-loops.md"[^>]*rel="alternate"/.test(
        await headHtml(),
      )
        ? 1
        : 0,
    '1',
  );
  await report.check(
    'page links what describes it',
    async () => ((await headHtml()).includes('rel="describedby"') ? 1 : 0),
    '1',
  );
};
