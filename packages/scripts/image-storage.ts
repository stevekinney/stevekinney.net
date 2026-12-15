import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { IMAGE_RENDER_HOST } from '@stevekinney/utilities/image-manifest';
import { IMMUTABLE_CACHE_CONTROL } from '@stevekinney/utilities/image-variants';

/**
 * The R2 bucket behind the image host. Reads go through the public host, which needs no
 * credential; writes shell out to wrangler, which uses the developer's `wrangler login` session or
 * `CLOUDFLARE_API_TOKEN` when one is set.
 */
export const IMAGE_BUCKET = 'stevekinney-net-assets';

/** How long to wait after a 429 before asking the host again. */
const RATE_LIMIT_RETRY_DELAY_MILLISECONDS = 5000;
const RATE_LIMIT_ATTEMPTS = 6;

/**
 * The longest one request to the host may take: the whole budget the code already gives a rate
 * limit (six attempts, five seconds apart). A host that has not answered in the time it would take
 * to retry through a rate limit is not going to.
 */
export const REQUEST_TIMEOUT_MILLISECONDS =
  RATE_LIMIT_ATTEMPTS * RATE_LIMIT_RETRY_DELAY_MILLISECONDS;

/**
 * The longest one wrangler call may take. An upload streams a whole source file, the largest being
 * a video, so it gets ten requests' worth; a call that outlasts that is hung on a login prompt or a
 * dead connection, not working.
 */
export const WRANGLER_TIMEOUT_MILLISECONDS = 10 * REQUEST_TIMEOUT_MILLISECONDS;

export type CommandResult = { exitCode: number; output: string };

/** Runs wrangler with the given arguments, optionally writing `input` to its standard input. */
export type WranglerRunner = (args: readonly string[], input?: Buffer) => Promise<CommandResult>;

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export class ImageStorageError extends Error {}

/** Runs a command to completion, killing it when it outlasts `timeoutMilliseconds`. */
export const runCommand = (
  command: string,
  args: readonly string[],
  input?: Buffer,
  timeoutMilliseconds: number = WRANGLER_TIMEOUT_MILLISECONDS,
): Promise<CommandResult> =>
  new Promise((resolve, reject) => {
    // The sync runs under `node --import tsx`; wrangler must not inherit that loader.
    const environment = { ...process.env };
    delete environment.NODE_OPTIONS;
    const child = spawn(command, [...args], {
      cwd: repositoryRoot,
      env: environment,
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      signal: AbortSignal.timeout(timeoutMilliseconds),
    });
    const chunks: Buffer[] = [];
    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', (error) =>
      reject(
        error.name === 'AbortError'
          ? new ImageStorageError(
              `\`${command} ${args.slice(0, 3).join(' ')}\` did not finish within ${timeoutMilliseconds / 1000} seconds and was stopped.`,
              { cause: error },
            )
          : error,
      ),
    );
    child.on('close', (exitCode) =>
      resolve({ exitCode: exitCode ?? 1, output: Buffer.concat(chunks).toString('utf8').trim() }),
    );
    if (input && child.stdin) {
      // A wrangler that exits early closes the pipe; the exit code reports that failure.
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });

export const runWrangler: WranglerRunner = (args, input) =>
  runCommand('bunx', ['wrangler', ...args], input);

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
    if (error instanceof ImageStorageError) throw error;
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
      IMMUTABLE_CACHE_CONTROL,
    ],
    bytes,
  );
  if (result.exitCode !== 0) {
    throw new ImageStorageError(`Failed to upload ${objectKey}:\n${result.output}`);
  }
};

type HeadFetcher = (
  url: string,
  init: { method: 'HEAD'; signal: AbortSignal },
) => Promise<{ status: number }>;

export type ObjectFetcher = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<{ status: number; arrayBuffer: () => Promise<ArrayBuffer> }>;

/**
 * Sends a request to the public host until it answers with something other than 429. The host
 * rate-limits bursts, so those are retried; the caller decides what every other status means.
 */
const withRateLimitRetry = async <T extends { status: number }>(
  send: (signal: AbortSignal) => Promise<T>,
  url: string,
  retryDelayMilliseconds: number,
  timeoutMilliseconds: number,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    let response: T;
    try {
      response = await send(AbortSignal.timeout(timeoutMilliseconds));
    } catch (error) {
      // A fetch or a body read that fails, or is stopped by the timeout, reaches the commands as one
      // clear error instead of a stack trace.
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new ImageStorageError(
        timedOut
          ? `${url} did not answer within ${timeoutMilliseconds / 1000} seconds.`
          : `Could not reach ${url}: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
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
  retryDelayMilliseconds = RATE_LIMIT_RETRY_DELAY_MILLISECONDS,
  timeoutMilliseconds = REQUEST_TIMEOUT_MILLISECONDS,
): Promise<boolean> => {
  const url = `${IMAGE_RENDER_HOST}/${objectKey}`;
  const { status } = await withRateLimitRetry(
    (signal) => fetcher(url, { method: 'HEAD', signal }),
    url,
    retryDelayMilliseconds,
    timeoutMilliseconds,
  );
  if (status === 200) return true;
  if (status === 404) return false;
  throw new ImageStorageError(`Unexpected status ${status} from HEAD ${url}.`);
};

/** The bytes the bucket holds for an object, read through the image host Worker, or null when it has none. */
export const fetchImageObject = async (
  objectKey: string,
  fetcher: ObjectFetcher = fetch,
  retryDelayMilliseconds = RATE_LIMIT_RETRY_DELAY_MILLISECONDS,
  timeoutMilliseconds = REQUEST_TIMEOUT_MILLISECONDS,
): Promise<Buffer | null> => {
  const url = `${IMAGE_RENDER_HOST}/${objectKey}`;
  // The body is read inside the retried request, so a download that outlasts the timeout is the
  // same clear error as a request that never answers.
  const { status, bytes } = await withRateLimitRetry(
    async (signal) => {
      const response = await fetcher(url, { signal });
      return { status: response.status, bytes: await response.arrayBuffer() };
    },
    url,
    retryDelayMilliseconds,
    timeoutMilliseconds,
  );
  if (status === 200) return Buffer.from(bytes);
  if (status === 404) return null;
  throw new ImageStorageError(`Unexpected status ${status} from GET ${url}.`);
};

type VariantFetcher = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<{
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
  retryDelayMilliseconds = RATE_LIMIT_RETRY_DELAY_MILLISECONDS,
  timeoutMilliseconds = REQUEST_TIMEOUT_MILLISECONDS,
): Promise<boolean> => {
  const url = `${IMAGE_RENDER_HOST}/${variantKey}`;
  const { status, cacheControl } = await withRateLimitRetry(
    async (signal) => {
      const response = await fetcher(url, { signal });
      await response.arrayBuffer();
      return { status: response.status, cacheControl: response.headers.get('Cache-Control') ?? '' };
    },
    url,
    retryDelayMilliseconds,
    timeoutMilliseconds,
  );
  return status === 200 && cacheControl.includes('immutable');
};
