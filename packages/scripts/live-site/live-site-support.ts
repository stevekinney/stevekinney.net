/** What every live-site suite shares: a reporter that prints PASS and FAIL lines, and `fetch`. */

export type LiveContext = {
  /** Where requests go: the live site, or a preview passed with `--origin`. */
  origin: string;
  /** The origin the build writes into canonical links, the sitemap and structured data. */
  canonicalOrigin: string;
  redirectsPath: string;
  report: Reporter;
};

export type Reporter = {
  /** Compare what `actual` yields with `expected`. A thrown error fails the check instead. */
  check: (
    name: string,
    actual: () => string | number | Promise<string | number>,
    expected: string,
  ) => Promise<void>;
  /** Report a failure that has no expected value. */
  fail: (message: string) => void;
  failures: () => number;
  checks: () => number;
};

export const createReporter = (write: (line: string) => void = console.log): Reporter => {
  let failures = 0;
  let checks = 0;
  return {
    check: async (name, actual, expected): Promise<void> => {
      checks += 1;
      let got: string;
      try {
        got = String(await actual());
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures += 1;
        write(`FAIL ${name}: got [error: ${message}], expected [${expected}]`);
        return;
      }
      if (got === expected) {
        write(`PASS ${name}`);
      } else {
        failures += 1;
        write(`FAIL ${name}: got [${got}], expected [${expected}]`);
      }
    },
    fail: (message): void => {
      checks += 1;
      failures += 1;
      write(`FAIL ${message}`);
    },
    failures: (): number => failures,
    checks: (): number => checks,
  };
};

/** Run a function once, on first use, and hand every caller the same promise. */
export const once = <T>(produce: () => Promise<T>): (() => Promise<T>) => {
  let promise: Promise<T> | undefined;
  return (): Promise<T> => (promise ??= produce());
};

export type LiveResponse = {
  status: number;
  headers: Headers;
  bytes: Uint8Array;
  text: string;
  /** One response header, or an empty string when it is absent. */
  header: (name: string) => string;
};

const requestTimeoutMilliseconds = 30_000;

/** Fetch a URL without following redirects, so a 3xx is observed as it was sent. */
export const fetchLive = async (url: string, accept?: string): Promise<LiveResponse> => {
  const response = await fetch(url, {
    redirect: 'manual',
    headers: accept === undefined ? undefined : { Accept: accept },
    signal: AbortSignal.timeout(requestTimeoutMilliseconds),
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    status: response.status,
    headers: response.headers,
    bytes,
    text: new TextDecoder().decode(bytes),
    header: (name): string => response.headers.get(name) ?? '',
  };
};

export const sameBytes = (left: Uint8Array, right: Uint8Array): boolean =>
  left.length === right.length && left.every((byte, index) => byte === right[index]);
