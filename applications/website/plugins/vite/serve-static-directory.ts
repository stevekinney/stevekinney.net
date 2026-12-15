import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream';
import type { Connect } from 'vite';

import { escapesRoot } from '@stevekinney/utilities/path-containment';

type StaticHeaders = Record<string, number | string>;

type ServeStaticDirectoryOptions = {
  /** Absolute directory that file paths are resolved against. */
  rootDirectory: string;
  /** Returns the on-disk path for a matching request, or `null` to skip. */
  matchRequest: (pathname: string) => string | null;
  /** Maps a file extension (lowercased, including `.`) to a Content-Type. */
  mimeTypes: Record<string, string>;
  /** Adds response headers after the Content-Type and Content-Length headers. */
  headers?: (relativeFilePath: string) => StaticHeaders;
};

type ByteRange = { start: number; end: number };

/** What a missing or unreadable-as-a-file path looks like; anything else is a real fault. */
const missingFileCodes = new Set(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG']);

const parsePathname = (url: string): string | null => {
  try {
    return decodeURIComponent(new URL(url, 'http://localhost').pathname);
  } catch {
    return null;
  }
};

/**
 * Reads a `Range` header against a file of `size` bytes. Returns `'ignore'` for a header this
 * server does not honour (another unit, several ranges, bad syntax), which RFC 9110 says to
 * answer with the whole file, and `'unsatisfiable'` for a single range that starts past the end.
 */
const parseRange = (header: string, size: number): ByteRange | 'ignore' | 'unsatisfiable' => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return 'ignore';

  const [, first, last] = match;
  if (first === '' && last === '') return 'ignore';

  if (first === '') {
    // A suffix range: the final `last` bytes.
    const suffixLength = Number(last);
    if (suffixLength === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffixLength), end: size - 1 };
  }

  const start = Number(first);
  const end = last === '' ? size - 1 : Math.min(Number(last), size - 1);
  if (last !== '' && Number(last) < start) return 'ignore';
  if (start >= size) return 'unsatisfiable';
  return { start, end };
};

/**
 * Connect middleware that serves files from a directory under a URL-prefix
 * filter, with extension → MIME-type lookup and a path-traversal guard.
 *
 * Files are streamed, `GET` and `HEAD` are answered, a single `Range` is honoured so video and
 * audio can seek, and any other method on an existing file gets a 405. A path that is not a file
 * falls through to the next middleware; every other filesystem error is passed to `next(error)`.
 */
export function serveStaticDirectory(
  options: ServeStaticDirectoryOptions,
): Connect.NextHandleFunction {
  const rootDirectory = path.resolve(options.rootDirectory);
  const { headers, matchRequest, mimeTypes } = options;

  return async (request, response, next) => {
    if (!request.url) return next();

    const pathname = parsePathname(request.url);
    if (!pathname) return next();

    let relativeFilePath: string | null;
    try {
      relativeFilePath = matchRequest(pathname);
    } catch (error) {
      // An async middleware that throws is an unhandled rejection, not a 500.
      return next(error);
    }
    if (relativeFilePath === null) return next();

    const contentType = mimeTypes[path.extname(pathname).toLowerCase()];
    if (!contentType) return next();

    const filePath = path.resolve(rootDirectory, relativeFilePath);
    const relativeToRoot = path.relative(rootDirectory, filePath);
    if (escapesRoot(relativeToRoot)) return next();

    let size: number;
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) return next();
      size = fileStat.size;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code && missingFileCodes.has(code) ? next() : next(error);
    }

    const method = request.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      response.statusCode = 405;
      response.setHeader('Allow', 'GET, HEAD');
      response.setHeader('Content-Length', 0);
      response.end();
      return;
    }

    const rangeHeader = request.headers?.range;
    const range = typeof rangeHeader === 'string' ? parseRange(rangeHeader, size) : 'ignore';

    if (range === 'unsatisfiable') {
      response.statusCode = 416;
      response.setHeader('Content-Range', `bytes */${size}`);
      response.setHeader('Content-Length', 0);
      response.end();
      return;
    }

    const byteRange = range === 'ignore' ? null : range;
    response.statusCode = byteRange ? 206 : 200;
    response.setHeader('Content-Type', contentType);
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Cache-Control', 'no-cache');
    if (byteRange) {
      response.setHeader('Content-Range', `bytes ${byteRange.start}-${byteRange.end}/${size}`);
      response.setHeader('Content-Length', byteRange.end - byteRange.start + 1);
    } else {
      response.setHeader('Content-Length', size);
    }

    for (const [name, value] of Object.entries(headers?.(relativeFilePath) ?? {})) {
      response.setHeader(name, value);
    }

    if (method === 'HEAD' || size === 0) {
      response.end();
      return;
    }

    pipeline(createReadStream(filePath, byteRange ?? undefined), response, (error) => {
      if (!error) return;
      // Once a byte is out the status line is gone; the only honest move is to cut the connection.
      if (response.headersSent) response.destroy(error);
      else next(error);
    });
  };
}
