import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { serveStaticDirectory } from '../../plugins/vite/serve-static-directory.ts';

let rootDirectory: string;

beforeEach(async () => {
  rootDirectory = await mkdtemp(path.join(os.tmpdir(), 'serve-static-directory-'));
});

afterEach(async () => {
  await rm(rootDirectory, { recursive: true, force: true });
});

const request = async (
  relativeFilePath: string,
): Promise<{ served: string | null; passedThrough: boolean }> => {
  const handler = serveStaticDirectory({
    rootDirectory: path.join(rootDirectory, 'public'),
    matchRequest: () => relativeFilePath,
    mimeTypes: { '.png': 'image/png' },
  });
  let served: string | null = null;
  let passedThrough = false;
  await handler(
    { url: '/image.png' } as never,
    {
      setHeader: () => {},
      end: (content: Buffer) => {
        served = content.toString('utf8');
      },
    } as never,
    () => {
      passedThrough = true;
    },
  );
  return { served, passedThrough };
};

describe('serveStaticDirectory containment', () => {
  it('serves a file inside a directory whose name begins with two dots', async () => {
    await mkdir(path.join(rootDirectory, 'public', '..hidden'), { recursive: true });
    await writeFile(path.join(rootDirectory, 'public', '..hidden', 'image.png'), 'inside');
    expect(await request('..hidden/image.png')).toEqual({ served: 'inside', passedThrough: false });
  });

  it('refuses a path that climbs out of the root', async () => {
    await mkdir(path.join(rootDirectory, 'public'), { recursive: true });
    await writeFile(path.join(rootDirectory, 'secret.png'), 'outside');
    expect(await request('../secret.png')).toEqual({ served: null, passedThrough: true });
  });
});
