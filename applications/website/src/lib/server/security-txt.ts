const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

/** RFC 9116 recommends an expiry of less than a year, so the file is never stale for long. */
export const SECURITY_TXT_VALIDITY_DAYS = 364;

/**
 * The text of `/.well-known/security.txt` and `/security.txt`. It expires 364 days after the
 * start of the UTC day it is built, so each deploy renews it, and a file that nobody renews
 * lapses visibly instead of quietly lying. Pass the time in; only the routes read the clock.
 */
export const buildSecurityTxt = (now: Date): string => {
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const expires = new Date(startOfDay + SECURITY_TXT_VALIDITY_DAYS * DAY_IN_MILLISECONDS);

  return `# Format according to RFC 9116 (https://www.rfc-editor.org/rfc/rfc9116.html)

# Contact information for reporting security vulnerabilities
Contact: https://github.com/stevekinney/stevekinney.net/issues

# Encryption key for secure communications
Encryption: https://stevekinney.com/pgp-key.txt

# Preferred languages for security reports
Preferred-Languages: en

# Expiration date for this file, renewed by every build
Expires: ${expires.toISOString()}
`;
};

/** Read once, so both routes of one build write the same file. */
const buildTime = new Date();

export const securityTxtResponse = (now: Date = buildTime): Response =>
  new Response(buildSecurityTxt(now), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
