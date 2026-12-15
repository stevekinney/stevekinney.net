import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { serveStaticDirectory } from '../../plugins/vite/serve-static-directory.ts';
import { runMiddleware } from './middleware-harness.ts';

let rootDirectory: string;

beforeEach(async () => {
  rootDirectory = await mkdtemp(path.join(os.tmpdir(), 'serve-static-directory-'));
  await mkdir(path.join(rootDirectory, 'public'), { recursive: true });
});

afterEach(async () => {
  await rm(rootDirectory, { recursive: true, force: true });
});

const handlerFor = (matchRequest: (pathname: string) => string | null) =>
  serveStaticDirectory({
    rootDirectory: path.join(rootDirectory, 'public'),
    matchRequest,
    mimeTypes: { '.png': 'image/png', '.mp4': 'video/mp4' },
  });

const request = async (relativeFilePath: string) => {
  const result = await runMiddleware(
    handlerFor(() => relativeFilePath),
    { url: '/image.png' },
  );
  return { served: result.passedThrough ? null : result.body, passedThrough: result.passedThrough };
};

describe('serveStaticDirectory containment', () => {
  it('serves a file inside a directory whose name begins with two dots', async () => {
    await mkdir(path.join(rootDirectory, 'public', '..hidden'), { recursive: true });
    await writeFile(path.join(rootDirectory, 'public', '..hidden', 'image.png'), 'inside');
    expect(await request('..hidden/image.png')).toEqual({ served: 'inside', passedThrough: false });
  });

  it('refuses a path that climbs out of the root', async () => {
    await writeFile(path.join(rootDirectory, 'secret.png'), 'outside');
    expect(await request('../secret.png')).toEqual({ served: null, passedThrough: true });
  });
});

describe('serveStaticDirectory delivery', () => {
  const video = '0123456789';
  const serve = (init: { method?: string; range?: string } = {}) =>
    runMiddleware(
      handlerFor((pathname) => pathname.slice(1)),
      {
        url: '/clip.mp4',
        method: init.method,
        headers: init.range ? { range: init.range } : {},
      },
    );

  beforeEach(async () => {
    await writeFile(path.join(rootDirectory, 'public', 'clip.mp4'), video);
  });

  it('serves the whole file with its length and advertises byte ranges', async () => {
    const result = await serve();
    expect(result.status).toBe(200);
    expect(result.body).toBe(video);
    expect(result.headers.get('Content-Type')).toBe('video/mp4');
    expect(result.headers.get('Content-Length')).toBe(10);
    expect(result.headers.get('Accept-Ranges')).toBe('bytes');
  });

  it.each([
    ['bytes=2-5', '2345', 'bytes 2-5/10'],
    ['bytes=7-', '789', 'bytes 7-9/10'],
    ['bytes=-3', '789', 'bytes 7-9/10'],
    ['bytes=8-99', '89', 'bytes 8-9/10'],
  ])('answers %s with 206 and a Content-Range', async (range, body, contentRange) => {
    const result = await serve({ range });
    expect(result.status).toBe(206);
    expect(result.body).toBe(body);
    expect(result.headers.get('Content-Range')).toBe(contentRange);
    expect(result.headers.get('Content-Length')).toBe(body.length);
  });

  it.each(['bytes=10-', 'bytes=50-60', 'bytes=-0'])(
    'answers the unsatisfiable %s with 416',
    async (range) => {
      const result = await serve({ range });
      expect(result.status).toBe(416);
      expect(result.headers.get('Content-Range')).toBe('bytes */10');
      expect(result.body).toBe('');
    },
  );

  it.each(['items=0-1', 'bytes=0-1,4-5', 'bytes=5-2', 'bytes=-', 'nonsense'])(
    'ignores the Range header %s and serves the whole file',
    async (range) => {
      const result = await serve({ range });
      expect(result.status).toBe(200);
      expect(result.body).toBe(video);
    },
  );

  it('answers HEAD with the headers of a GET and no body', async () => {
    const result = await serve({ method: 'HEAD' });
    expect(result.status).toBe(200);
    expect(result.body).toBe('');
    expect(result.headers.get('Content-Length')).toBe(10);
    expect(result.headers.get('Content-Type')).toBe('video/mp4');
  });

  it('answers HEAD for a range with 206 and no body', async () => {
    const result = await serve({ method: 'HEAD', range: 'bytes=0-3' });
    expect(result.status).toBe(206);
    expect(result.body).toBe('');
    expect(result.headers.get('Content-Range')).toBe('bytes 0-3/10');
  });

  it('refuses other methods on an existing file with 405 and an Allow header', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const result = await serve({ method });
      expect(result.status).toBe(405);
      expect(result.headers.get('Allow')).toBe('GET, HEAD');
      expect(result.passedThrough).toBe(false);
    }
  });

  it('hands a missing file or a directory on, whatever the method', async () => {
    await mkdir(path.join(rootDirectory, 'public', 'folder.png'));
    const missing = await runMiddleware(
      handlerFor(() => 'absent.png'),
      { url: '/absent.png', method: 'POST' },
    );
    const directory = await runMiddleware(
      handlerFor(() => 'folder.png'),
      { url: '/folder.png' },
    );
    expect(missing).toMatchObject({ passedThrough: true, error: undefined });
    expect(directory).toMatchObject({ passedThrough: true, error: undefined });
  });

  it('passes an unexpected filesystem error on instead of swallowing it', async () => {
    // A NUL byte makes `stat` throw ERR_INVALID_ARG_VALUE, which is not a missing file.
    const result = await runMiddleware(
      handlerFor(() => 'bad\0name.png'),
      { url: '/bad.png' },
    );
    expect(result.passedThrough).toBe(true);
    expect(result.error).toBeInstanceOf(Error);
  });

  it('passes an error from the request matcher on instead of rejecting', async () => {
    const result = await runMiddleware(
      handlerFor(() => {
        throw new Error('matcher failed');
      }),
      { url: '/clip.mp4' },
    );
    expect(result.passedThrough).toBe(true);
    expect((result.error as Error).message).toBe('matcher failed');
  });
});
