import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { imageObjectUrl } from '@stevekinney/utilities/image-manifest';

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

export const deleteImageObject = async (
  objectKey: string,
  runner: WranglerRunner = runWrangler,
): Promise<void> => {
  const result = await runner(['r2', 'object', 'delete', objectPath(objectKey), '--remote']);
  if (result.exitCode !== 0) {
    throw new ImageStorageError(`Failed to delete ${objectKey}:\n${result.output}`);
  }
};

type Fetcher = (url: string, init: { method: 'HEAD' }) => Promise<{ status: number }>;

const RATE_LIMIT_ATTEMPTS = 6;

/**
 * Whether the public host already serves an object. The host rate-limits bursts with 429, so
 * those are retried; any other unexpected status is an error rather than a guess.
 */
export const imageObjectExists = async (
  objectKey: string,
  fetcher: Fetcher = fetch,
  retryDelayMilliseconds = 5000,
): Promise<boolean> => {
  const url = imageObjectUrl(objectKey);
  for (let attempt = 1; ; attempt++) {
    const { status } = await fetcher(url, { method: 'HEAD' });
    if (status === 200) return true;
    if (status === 404) return false;
    if (status === 429 && attempt < RATE_LIMIT_ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMilliseconds));
      continue;
    }
    throw new ImageStorageError(`Unexpected status ${status} from HEAD ${url}.`);
  }
};
