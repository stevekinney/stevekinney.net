import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { checkA11y, injectAxe } from 'axe-playwright';
import { toString } from 'mdast-util-to-string';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import type { GeneratedContent } from '@stevekinney/utilities/content-types';
import { markdownTwinPath } from '@stevekinney/utilities/agent-text-paths';
import { url } from '@stevekinney/utilities/metadata';

test('every page has a Markdown twin in the static deployment output', async () => {
  const content = JSON.parse(
    await readFile(new URL('../.generated/content-data.json', import.meta.url), 'utf8'),
  ) as GeneratedContent;
  const output = new URL('../build/', import.meta.url);
  const routes = Object.values(content.routes);

  expect(routes.length).toBeGreaterThan(0);
  for (const route of routes) {
    const twin = await readFile(new URL(markdownTwinPath(route.path).slice(1), output), 'utf8');
    expect(twin).toContain(`Canonical: ${url}${route.path}\n`);
    expect(twin).toContain(`> ${route.description.replace(/\s+/g, ' ').trim()}`);
  }
});

test('writing post pages render prerendered content with code-block enhancement', async ({
  page,
}) => {
  await page.goto('/writing/setup-python');

  await expect(
    page.getByRole('heading', { name: 'Setting Up a Python Environment on macOS' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy code' }).first()).toBeVisible();
});

test('course lesson pages render prerendered content with code-block enhancement', async ({
  page,
}) => {
  await page.goto('/courses/testing/the-basics');

  await expect(page.getByRole('heading', { name: 'Starting with Simple Tests' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy code' }).first()).toBeVisible();
});

test('mermaid diagrams are progressively enhanced on content pages', async ({ page }) => {
  await page.goto('/writing/ai-gateway-durable-workflows');

  await expect(page.locator('[data-mermaid] svg').first()).toBeVisible();
  await expect(page.locator('[data-mermaid] .mermaid-source')).toHaveCount(0);
});

test('every Mermaid diagram renders on lessons with multiple diagrams', async ({ page }) => {
  // Any lesson with exactly two Mermaid diagrams works as the fixture.
  await page.goto('/courses/enterprise-ui/dependency-management');

  const diagrams = page.locator('[data-mermaid]');
  await expect(diagrams).toHaveCount(2);
  await expect(diagrams.locator('.mermaid-diagram > svg')).toHaveCount(2);
  await expect(diagrams.locator('.mermaid-source')).toHaveCount(0);
});

test('lesson Mermaid renders when the table-of-contents chunk fails', async ({ page }) => {
  // Any lesson with exactly one Mermaid diagram, linked by title from its course page, works as
  // the fixture.
  const coursePath = '/courses/enterprise-ui';
  await page.goto(coursePath);

  const entryUrl = new URL('/generated/content-enhancements/content-enhancements.js', page.url());
  const entry = await page.request.get(entryUrl.href);
  expect(entry.ok()).toBe(true);
  const chunk = /import\(["']([^"']+)["']\)+\.enhanceTableOfContents/.exec(await entry.text());
  if (!chunk) throw new Error('Missing table-of-contents dynamic import');
  const chunkUrl = new URL(chunk[1], entryUrl);
  const failedChunk = page.waitForEvent(
    'requestfailed',
    (request) => request.url() === chunkUrl.href,
  );
  await page.route(chunkUrl.href, (route) => route.abort());

  await page.getByRole('link', { name: 'The Strangler Fig Pattern', exact: true }).first().click();
  await failedChunk;
  await expect(page.locator('[data-mermaid] .mermaid-diagram > svg')).toBeVisible();
  await expect(page.locator('[data-mermaid] .mermaid-source')).toHaveCount(0);
});

test('code controls, tables, and Mermaid initialize without the image-copy chunk', async ({
  page,
}) => {
  const entry = await page.request.get('/generated/content-enhancements/content-enhancements.js');
  expect(entry.ok()).toBe(true);
  const codeBlocksImport = /import\(["']([^"']+)["']\)+\.enhanceCodeBlocks/.exec(
    await entry.text(),
  );
  if (!codeBlocksImport) throw new Error('Missing code-block enhancement import');

  const codeBlocks = await page.request.get(new URL(codeBlocksImport[1], entry.url()).href);
  expect(codeBlocks.ok()).toBe(true);
  const imageCopyImport = /import\(["']([^"']+)["']\)/.exec(await codeBlocks.text());
  if (!imageCopyImport) throw new Error('Missing image-copy import');

  const imageCopyUrl = new URL(imageCopyImport[1], codeBlocks.url()).href;
  let imageCopyRequests = 0;
  await page.route(imageCopyUrl, (route) => {
    imageCopyRequests += 1;
    return route.abort();
  });
  const uncaughtErrors: Error[] = [];
  page.on('pageerror', (error) => uncaughtErrors.push(error));
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, 'write', {
      value: () =>
        Promise.reject(new DOMException('Clipboard permission denied', 'NotAllowedError')),
    });
  });

  await page.goto('/courses/aws/what-is-cloudwatch');
  await expect(
    page.locator('[data-content-document][data-content-enhanced="true"]'),
  ).toBeAttached();
  expect(imageCopyRequests).toBe(0);

  await expect(page.locator('[data-mermaid] .mermaid-diagram > svg')).toBeVisible();
  await expect(page.locator('[data-mermaid] .mermaid-source')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy table', exact: true }).first()).toBeVisible();

  const codeBlock = page.locator('[data-language]').first();
  const copyCode = codeBlock.getByRole('button', { name: 'Copy code' });
  const copyImage = codeBlock.getByRole('button', { name: 'Copy as image' });
  await codeBlock.hover();
  await expect(copyCode.locator('..')).toHaveCSS('opacity', '1');
  await expect(copyImage).toBeVisible();

  const failedImageCopy = page.waitForEvent(
    'requestfailed',
    (request) => request.url() === imageCopyUrl,
  );
  await copyImage.click();
  await failedImageCopy;
  await expect(copyCode.locator('..')).toHaveCSS('opacity', '1');
  expect(imageCopyRequests).toBe(1);
  expect(uncaughtErrors).toEqual([]);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test('copy buttons show without a hover and stay off the code', async ({ page }) => {
    await page.goto('/courses/aws/what-is-cloudwatch');
    await expect(
      page.locator('[data-content-document][data-content-enhanced="true"]'),
    ).toBeAttached();

    const codeBlock = page.locator('[data-language]').first();
    const buttons = codeBlock.getByRole('button', { name: 'Copy code' }).locator('..');
    await expect(buttons).toHaveCSS('opacity', '1');

    const code = await codeBlock.locator('pre').boundingBox();
    const row = await buttons.boundingBox();
    expect(row!.y).toBeGreaterThanOrEqual(code!.y + code!.height);
  });
});

test('folded callouts use native details state on content pages', async ({ page }) => {
  await page.goto('/courses/figma/number-variable-tokens');

  const callout = page.locator('details[data-callout="example"]');
  await expect(callout).toBeVisible();
  await expect(callout).not.toHaveAttribute('open', '');
  await callout.locator('summary').click();
  await expect(callout).toHaveAttribute('open', '');
  await callout.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(callout).not.toHaveAttribute('open', '');
});

test('tailwind playground previews are progressively enhanced on content pages', async ({
  page,
}) => {
  await page.goto('/courses/tailwind/utility-first');

  await expect(page.locator('[data-content-document][data-content-enhanced="true"]')).toBeVisible();
  const playground = page.locator('[data-tailwind-playground]').first();

  await expect(playground.getByRole('button').first()).toBeVisible();
  await expect(playground).not.toHaveAttribute('aria-hidden', 'true');
  await expect(playground).not.toHaveAttribute('role', 'presentation');
  await expect(playground).not.toHaveAttribute('inert', '');
});

test('scrollable code blocks are reachable by keyboard', async ({ page }) => {
  await page.goto('/writing/setup-python');
  // Whether a block actually overflows depends on font metrics, so wait for
  // fonts before measuring — otherwise this silently checks nothing.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  const scrollable = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-language], [data-mermaid]'))
      .flatMap((element) => [element, ...element.querySelectorAll('div')])
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => ({
        tabIndex: (element as HTMLElement).tabIndex,
        html: element.outerHTML.slice(0, 120),
      })),
  );

  expect(scrollable.length).toBeGreaterThan(0);
  for (const region of scrollable) {
    expect(region.tabIndex, `not keyboard focusable: ${region.html}`).toBe(0);
  }
});

test('content enhancements apply exactly once per document', async ({ page }) => {
  await page.goto('/writing/setup-python');
  // Counting before the enhancers finish would read a half-applied page: too
  // early and there is no table of contents at all, or only the first of two.
  // Wait for the enhanced marker, then for the network to settle, so a second
  // module instance has had its chance to load and duplicate the nav.
  await expect(page.locator('[data-content-document][data-content-enhanced="true"]')).toBeVisible();
  await page.waitForLoadState('networkidle');

  // The entry is loaded with a cache-busting query while its chunks import it
  // back bare, so the browser can instantiate the module twice. If both
  // instances enhance, every injected element is duplicated.
  const counts = await page.evaluate(() => ({
    contentDocuments: document.querySelectorAll('[data-content-document]').length,
    tableOfContents: document.querySelectorAll('nav[aria-label="On this page"]').length,
  }));

  expect(counts.contentDocuments).toBe(1);
  expect(counts.tableOfContents).toBe(1);
});

test('writing post page has no accessibility violations', async ({ page }) => {
  await page.goto('/writing/setup-python');
  // Overflow, and therefore the scrollable-region-focusable rule, depends on
  // font metrics. Without this the check races font loading and fails ~4% of
  // runs on whichever violations happen to be live at that instant. Audit the
  // enhanced page too, since enhancers inject landmarks and controls of their
  // own that axe should see.
  await expect(page.locator('[data-content-document][data-content-enhanced="true"]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await injectAxe(page);
  // Report the offending rules and nodes on failure; without this a violation
  // surfaces only as "1 !== 0", which says nothing about what to fix.
  await checkA11y(page, undefined, {
    detailedReport: true,
    detailedReportOptions: { html: true },
  });
});

test('project pages link package-backed projects to npm', async ({ page }) => {
  await page.goto('/projects');

  const proseWriter = page.locator('.plates > li').filter({ hasText: 'Prose Writer' });
  await expect(proseWriter.getByRole('link', { name: 'npm', exact: true })).toHaveAttribute(
    'href',
    'https://www.npmjs.com/package/prose-writer',
  );

  await page.goto('/projects/cinder');

  await expect(page.getByRole('link', { name: 'npm', exact: true })).toHaveAttribute(
    'href',
    'https://www.npmjs.com/package/@lostgradient/cinder',
  );
  await expect(page.getByRole('link', { name: 'npm: chat', exact: true })).toHaveAttribute(
    'href',
    'https://www.npmjs.com/package/@lostgradient/chat',
  );
});

test('course recording links include affiliate parameters', async ({ page }) => {
  await page.goto('/courses');

  await expect(page.getByRole('link', { name: 'Master.dev', exact: true })).toHaveAttribute(
    'href',
    'https://master.dev/?utm_source=kinney&utm_medium=social&code=kinney',
  );
  await expect(page.getByRole('link', { name: 'here', exact: true })).toHaveAttribute(
    'href',
    'https://master.dev/teachers/steve-kinney/?utm_source=kinney&utm_medium=social&code=kinney',
  );
  await expect(
    page.getByRole('link', { name: /Deploying Web Applications on AWS, v3/ }),
  ).toHaveAttribute(
    'href',
    'https://master.dev/courses/aws-v3/?utm_source=kinney&utm_medium=social&code=kinney',
  );
});

test.describe('exactly one content document wrapper per content page', () => {
  // Regression: a shared markdown layout briefly added its own
  // `data-content-document` wrapper on top of the per-route one, which caused
  // every code block, table, and playground to be enhanced twice.
  const contentPages = [
    '/writing/setup-python',
    '/courses/testing',
    '/courses/testing/the-basics',
    '/courses/tailwind/utility-first',
  ];

  const courseLandingPages = [
    'ai-development',
    'aws',
    'enterprise-ui',
    'figma',
    'full-stack-typescript',
    'python-ai',
    'react-performance',
    'react-typescript',
    'self-testing-ai-agents',
    'storybook',
    'tailwind',
    'testing',
    'visual-studio-code',
    'web-security',
  ];

  for (const pagePath of contentPages) {
    test(`${pagePath} exposes a single data-content-document wrapper`, async ({ page }) => {
      await page.goto(pagePath);
      await expect(page.locator('[data-content-document]')).toHaveCount(1);
    });
  }

  for (const courseSlug of courseLandingPages) {
    test(`/courses/${courseSlug} exposes one owned H1 and prose document`, async ({ page }) => {
      await page.goto(`/courses/${courseSlug}`);
      const title = page.locator('main h1');
      await expect(title).toHaveCount(1);
      await expect(title).toBeVisible();
      await expect(
        page.getByRole('heading', { level: 1, name: await title.innerText(), exact: true }),
      ).toHaveCount(1);
      await expect(page.locator('[data-content-document]')).toHaveCount(1);
      await expect(page.locator('[data-content-document] .prose')).toHaveCount(1);
    });
  }
});

test('llms-full.txt holds everything but courses, and each course has its own full text', async ({
  request,
}) => {
  const [fullResponse, sitemapResponse] = await Promise.all([
    request.get('/llms-full.txt'),
    request.get('/sitemap.xml'),
  ]);
  expect(fullResponse.ok()).toBeTruthy();
  expect(sitemapResponse.ok()).toBeTruthy();

  const fullExport = await fullResponse.text();
  const sitemap = await sitemapResponse.text();
  // Every content image is rewritten to its published URL. A relative path here means the
  // export was built from a checkout that could not resolve the image.
  expect(fullExport).not.toMatch(/\]\((?:\.\/)?assets\//);
  const headings: { depth: number; text: string }[] = [];
  visit(unified().use(remarkParse).parse(fullExport), 'heading', (node) => {
    headings.push({ depth: node.depth, text: toString(node) });
  });
  expect(headings.filter(({ depth }) => depth === 1).map(({ text }) => text)).toEqual([
    'Steve Kinney',
  ]);
  expect(headings.filter(({ depth }) => depth === 2).map(({ text }) => text)).toEqual([
    'Blog Posts',
    'Course Walkthroughs',
    'Projects',
  ]);
  expect(fullExport).not.toMatch(/^URL: https:\/\/[^/]+\/courses\//m);

  const lessonUrls = [...sitemap.matchAll(/<loc>(https:\/\/[^<]+\/courses\/[^<]+\/[^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((value) => !value.endsWith('/open-graph.jpg'));
  expect(lessonUrls.length).toBeGreaterThan(0);

  const courses = new Set(lessonUrls.map((lessonUrl) => lessonUrl.split('/')[4]));
  for (const course of courses) {
    expect(fullExport).toContain(`](${url}/courses/${course}/llms-full.txt)`);
    const courseResponse = await request.get(`/courses/${course}/llms-full.txt`);
    expect(courseResponse.ok(), course).toBeTruthy();
    const courseExport = await courseResponse.text();
    for (const lessonUrl of lessonUrls.filter((value) => value.split('/')[4] === course)) {
      expect(
        courseExport.match(
          new RegExp(`^URL: ${lessonUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'gm'),
        ),
        lessonUrl,
      ).toHaveLength(1);
    }
  }
});
