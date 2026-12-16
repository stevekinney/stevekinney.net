import { expect, test } from '@playwright/test';

type Scenario = {
  name: string;
  path: string;
};

const scenarios: Scenario[] = [
  { name: 'home', path: '/' },
  { name: 'writing index', path: '/writing' },
  { name: 'writing post', path: '/writing/setup-python' },
  { name: 'course lesson', path: '/courses/testing/the-basics' },
  { name: 'agent loops writing reference', path: '/writing/agent-loops' },
  { name: 'AI gateway durable workflows', path: '/writing/ai-gateway-durable-workflows' },
  { name: 'self-testing AI agents course', path: '/courses/self-testing-ai-agents' },
  {
    name: 'self-testing AI agents lesson',
    path: '/courses/self-testing-ai-agents/configuring-playwright',
  },
];

/** Reads the pixel size from a JPEG's start-of-frame segment. */
const readJpegDimensions = (image: Buffer): { width: number; height: number } | null => {
  let offset = 2;

  while (offset + 9 < image.length && image[offset] === 0xff) {
    const marker = image[offset + 1];
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

    if (isStartOfFrame) {
      return { height: image.readUInt16BE(offset + 5), width: image.readUInt16BE(offset + 7) };
    }

    offset += 2 + image.readUInt16BE(offset + 2);
  }

  return null;
};

for (const scenario of scenarios) {
  test(`open graph image resolves for ${scenario.name}`, async ({ page }) => {
    const pageResponse = await page.goto(scenario.path);
    expect(pageResponse?.status()).toBe(200);

    const ogImage = page.locator('meta[property="og:image"]');
    const ogUrl = await ogImage.getAttribute('content');

    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('name', 'title');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
      'name',
      'description',
    );
    await expect(ogImage).toHaveAttribute('name', 'image');
    expect(ogUrl, 'og:image content should be present').toBeTruthy();
    expect(ogUrl).toContain('/open-graph.jpg?v=');
    await expect(page.locator('meta[property="og:image:type"]')).toHaveAttribute(
      'content',
      'image/jpeg',
    );
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
      'content',
      '1200',
    );
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute(
      'content',
      '630',
    );

    // Fetch using path only so we always hit the preview server, regardless of
    // the origin baked into prerendered HTML (which may point at port 4444).
    const { pathname, search } = new URL(ogUrl as string);
    const response = await page.request.get(`${pathname}${search}`);
    expect(response.status()).toBe(200);

    const contentType = response.headers()['content-type'] ?? '';
    expect(contentType).toContain('image/jpeg');

    // The file is served statically, so its bytes have to be what the `.jpg`
    // extension promises: a JPEG, at the dimensions the meta tags advertise.
    const body = await response.body();
    expect(body.byteLength).toBeGreaterThan(1000);
    expect([...body.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(readJpegDimensions(body)).toEqual({ width: 1200, height: 630 });
  });
}

test('places LinkedIn share metadata before canonical and feed links', async ({ page }) => {
  await page.goto('/writing/setup-python');

  const positions = await page.locator('head').evaluate((head) => {
    const elements = Array.from(head.children);
    const findPosition = (selector: string): number =>
      elements.findIndex((element) => element.matches(selector));

    return {
      title: findPosition('meta[property="og:title"]'),
      description: findPosition('meta[property="og:description"]'),
      image: findPosition('meta[property="og:image"]'),
      canonical: findPosition('link[rel="canonical"]'),
      writingFeed: findPosition('link[rel="alternate"][type="application/atom+xml"]'),
      llmsAlternate: findPosition('link[rel="alternate"][type="text/markdown"]'),
    };
  });

  expect(positions.title).toBeGreaterThanOrEqual(0);
  expect(positions.description).toBeGreaterThan(positions.title);
  expect(positions.image).toBeGreaterThan(positions.description);
  expect(positions.canonical).toBeGreaterThan(positions.image);
  expect(positions.writingFeed).toBeGreaterThan(positions.image);
  expect(positions.llmsAlternate).toBeGreaterThan(positions.image);
});
