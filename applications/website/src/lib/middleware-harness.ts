import { Writable } from 'node:stream';

type HarnessMiddleware = (
  request: never,
  response: never,
  next: (error?: unknown) => void,
) => unknown;

type HarnessRequest = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
};

export type HarnessResult = {
  status: number;
  headers: Map<string, number | string>;
  body: string;
  /** True when the middleware handed the request on, with or without an error. */
  passedThrough: boolean;
  error?: unknown;
};

class FakeResponse extends Writable {
  statusCode = 200;
  readonly headers = new Map<string, number | string>();
  readonly chunks: Buffer[] = [];
  private wroteBody = false;

  override _write(chunk: Buffer, _encoding: string, callback: () => void): void {
    this.wroteBody = true;
    this.chunks.push(Buffer.from(chunk));
    callback();
  }

  get headersSent(): boolean {
    return this.wroteBody;
  }

  setHeader(name: string, value: number | string): this {
    this.headers.set(name, value);
    return this;
  }
}

/**
 * Drives a Connect middleware with a fake request and a real `Writable` response, resolving once the
 * response finishes or the middleware passes the request on. No sockets and no server.
 */
export const runMiddleware = (
  middleware: HarnessMiddleware,
  request: HarnessRequest,
): Promise<HarnessResult> =>
  new Promise((resolve, reject) => {
    const response = new FakeResponse();
    let settled = false;

    const settle = (passedThrough: boolean, error?: unknown): void => {
      if (settled) return;
      settled = true;
      resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(response.chunks).toString('utf8'),
        passedThrough,
        error,
      });
    };

    response.on('finish', () => settle(false));
    response.on('close', () => settle(false));

    Promise.resolve(
      middleware(
        {
          url: request.url,
          method: request.method ?? 'GET',
          headers: request.headers ?? {},
        } as never,
        response as never,
        (error) => settle(true, error),
      ),
    ).catch(reject);
  });
