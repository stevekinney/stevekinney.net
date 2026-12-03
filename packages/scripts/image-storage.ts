import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { IMAGE_RENDER_HOST } from '@stevekinney/utilities/image-manifest';

/**
 * The R2 bucket behind the image host. Reads go through the public host, which needs no
 * credential; writes shell out to wrangler, which uses the developer's `wrangler login` session or
 * `CLOUDFLARE_API_TOKEN` when one is set.
 */
export const IMAGE_BUCKET = 'stevekinney-net-assets';

export const IMMUTABLE_OBJECT_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export type CommandResult = { exitCode: number; output: string };

/** Runs wrangler with the given arguments, optionally writing `input` to its standard input. */
export type WranglerRunner = (args: readonly string[], input?: Buffer) => Promise<CommandResult>;

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const runWrangler: WranglerRunner = (args, input) =>
  new Promise((resolve, reject) => {
    // The sync runs under `node --import tsx`; wrangler must not inherit that loader.
    const environment = { ...process.env };
    delete environment.NODE_OPTIONS;
    const child = spawn('bunx', ['wrangler', ...args], {
      cwd: repositoryRoot,
      env: environment,
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (exitCode) =>
      resolve({ exitCode: exitCode ?? 1, output: Buffer.concat(chunks).toString('utf8').trim() }),
    );
    if (input && child.stdin) {
      // A wrangler that exits early closes the pipe; the exit code reports that failure.
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });

export class ImageStorageError extends Error {}

const objectPath = (objectKey: string): string => `${IMAGE_BUCKET}/${objectKey}`;

/**
 * Fails with instructions unless wrangler can reach the bucket. `wrangler whoami` exits 0 when
 * logged out, so this asks for the bucket itself, which also proves the credential covers R2.
 */
export const assertImageStorageAccess = async (
  runner: WranglerRunner = runWrangler,
): Promise<void> => {
  let result: CommandResult;
  try {
    result = await runner(['r2', 'bucket', 'info', IMAGE_BUCKET]);
  } catch (error) {
    throw new ImageStorageError(
      `Could not run wrangler (${(error as Error).message}). Install dependencies with \`bun install\`.`,
      { cause: error },
    );
  }
  if (result.exitCode === 0) return;
  throw new ImageStorageError(
    [
      `wrangler cannot reach the R2 bucket '${IMAGE_BUCKET}', so images cannot be uploaded.`,
      'Run `bunx wrangler login`, or set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID to a token',
      'with R2 write access, then run `bun images:sync` again.',
      '',
      result.output,
    ].join('\n'),
  );
};

export const putImageObject = async (
  objectKey: string,
  bytes: Buffer,
  contentType: string,
  runner: WranglerRunner = runWrangler,
): Promise<void> => {
  const result = await runner(
    [
      'r2',
      'object',
      'put',
      objectPath(objectKey),
      '--remote',
      '--pipe',
      '--content-type',
      contentType,
      '--cache-control',
      IMMUTABLE_OBJECT_CACHE_CONTROL,
    ],
    bytes,
  );
  if (result.exitCode !== 0) {
    throw new ImageStorageError(`Failed to upload ${objectKey}:\n${result.output}`);
  }
};

type HeadFetcher = (url: string, init: { method: 'HEAD' }) => Promise<{ status: number }>;

export type ObjectFetcher = (
  url: string,
) => Promise<{ status: number; arrayBuffer: () => Promise<ArrayBuffer> }>;

const RATE_LIMIT_ATTEMPTS = 6;

/**
 * Sends a request to the public host until it answers with something other than 429. The host
 * rate-limits bursts, so those are retried; the caller decides what every other status means.
 */
const withRateLimitRetry = async <T extends { status: number }>(
  send: () => Promise<T>,
  retryDelayMilliseconds: number,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    const response = await send();
    if (response.status !== 429 || attempt >= RATE_LIMIT_ATTEMPTS) return response;
    await new Promise((resolve) => setTimeout(resolve, retryDelayMilliseconds));
  }
};

/**
 * Whether the bucket holds an object. Asked of the image host Worker, not the public domain, whose
 * edge would cache a "not found" for hours and keep serving it after the upload. Any status other than 200 or 404 is an error
 * rather than a guess.
 */
export const imageObjectExists = async (
  objectKey: string,
  fetcher: HeadFetcher = fetch,
  retryDelayMilliseconds = 5000,
): Promise<boolean> => {
  const url = `${IMAGE_RENDER_HOST}/${objectKey}`;
  const { status } = await withRateLimitRetry(
    () => fetcher(url, { method: 'HEAD' }),
    retryDelayMilliseconds,
  );
  if (status === 200) return true;
  if (status === 404) return false;
  throw new ImageStorageError(`Unexpected status ${status} from HEAD ${url}.`);
};

/** The bytes the bucket holds for an object, read through the image host Worker, or null when it has none. */
export const fetchImageObject = async (
  objectKey: string,
  fetcher: ObjectFetcher = fetch,
  retryDelayMilliseconds = 5000,
): Promise<Buffer | null> => {
  const url = `${IMAGE_RENDER_HOST}/${objectKey}`;
  const response = await withRateLimitRetry(() => fetcher(url), retryDelayMilliseconds);
  if (response.status === 200) return Buffer.from(await response.arrayBuffer());
  if (response.status === 404) return null;
  throw new ImageStorageError(`Unexpected status ${response.status} from GET ${url}.`);
};

type VariantFetcher = (url: string) => Promise<{
  status: number;
  headers: { get: (name: string) => string | null };
  arrayBuffer: () => Promise<ArrayBuffer>;
}>;

/**
 * Makes sure a variant is stored in the bucket, by asking the image host Worker for it: the Worker
 * serves a stored variant and renders and stores a missing one. Its answer is immutable only when
 * the object is in the bucket, so anything else (the short-lived source it falls back to when a
 * transform fails, or an error) means the variant does not exist yet. Returns whether it does.
 */
export const ensureImageVariant = async (
  variantKey: string,
  fetcher: VariantFetcher = fetch,
  retryDelayMilliseconds = 5000,
): Promise<boolean> => {
  const response = await withRateLimitRetry(
    () => fetcher(`${IMAGE_RENDER_HOST}/${variantKey}`),
    retryDelayMilliseconds,
  );
  await response.arrayBuffer();
  return (
    response.status === 200 && (response.headers.get('Cache-Control') ?? '').includes('immutable')
  );
};
